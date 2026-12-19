import json
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from fastapi import status
from sqlalchemy.orm import Session, joinedload
from app.api.v1.addresses import validate_hyderabad_address
from app.api.v1.coupons import compute_coupon_discount
from app.api.deps import log_audit
from app.core.config import settings
from app.core.database import critical_transaction
from app.core.exceptions import AppError
from app.services.email_service import generate_invoice_html, send_email_via_resend
from app.models import (
    BusinessSetting,
    Cart,
    CartItem,
    CouponRedemption,
    Customer,
    CustomerAddress,
    FinancialLedger,
    Inventory,
    InventoryMovement,
    Notification,
    Order,
    OrderItem,
    OrderStatusHistory,
    Payment,
    Product,
    StockReservation,
    User,
)

VALID_TRANSITIONS: dict[str, set[str]] = {
    "ORDER_PLACED": {"ORDER_CONFIRMED", "ORDER_ACCEPTED", "CANCELLED", "REJECTED"},
    "ORDER_CONFIRMED": {"ORDER_ACCEPTED", "PREPARING", "CANCELLED", "REJECTED"},
    "ORDER_ACCEPTED": {"PREPARING", "CANCELLED"},
    "PREPARING": {"READY_FOR_DISPATCH", "CANCELLED"},
    "READY_FOR_DISPATCH": {"ASSIGNED_TO_DELIVERY_PARTNER", "OUT_FOR_DELIVERY", "CANCELLED"},
    "ASSIGNED_TO_DELIVERY_PARTNER": {"OUT_FOR_DELIVERY", "CANCELLED"},
    "OUT_FOR_DELIVERY": {"DELIVERED"},
    "DELIVERED": set(),
    "CANCELLED": set(),
    "REJECTED": set(),
}


def release_order_reservations(db: Session, order: Order, actor: User | None, reason: str) -> None:
    reservations = (
        db.query(StockReservation)
        .filter(StockReservation.order_id == order.id, StockReservation.status == "ACTIVE")
        .all()
    )
    for res in reservations:
        inv = db.query(Inventory).filter(Inventory.product_id == res.product_id).first()
        if inv:
            prev_avail = inv.available_quantity
            inv.reserved_quantity = max(0, inv.reserved_quantity - res.quantity)
            db.add(InventoryMovement(
                product_id=res.product_id,
                movement_type="RELEASE",
                quantity_delta=res.quantity,
                previous_quantity=prev_avail,
                new_quantity=inv.available_quantity,
                reference_type="ORDER",
                reference_id=order.id,
                reason=reason,
                created_by_user_id=actor.id if actor else None,
            ))
        res.status = "RELEASED"


def commit_order_reservations(db: Session, order: Order, actor: User | None) -> None:
    reservations = (
        db.query(StockReservation)
        .filter(StockReservation.order_id == order.id, StockReservation.status == "ACTIVE")
        .all()
    )
    for res in reservations:
        inv = db.query(Inventory).filter(Inventory.product_id == res.product_id).first()
        if inv:
            prev_stock = inv.stock_quantity
            inv.stock_quantity = max(0, inv.stock_quantity - res.quantity)
            inv.reserved_quantity = max(0, inv.reserved_quantity - res.quantity)
            db.add(InventoryMovement(
                product_id=res.product_id,
                movement_type="DEDUCT",
                quantity_delta=-res.quantity,
                previous_quantity=prev_stock,
                new_quantity=inv.stock_quantity,
                reference_type="ORDER",
                reference_id=order.id,
                reason=f"Fulfilled order {order.order_number}",
                created_by_user_id=actor.id if actor else None,
            ))
        res.status = "COMMITTED"


def transition_order_status(
    db: Session,
    order: Order,
    new_status: str,
    actor: User | None,
    reason: str | None = None,
) -> Order:
    if new_status == order.status:
        return order
    allowed = VALID_TRANSITIONS.get(order.status, set())
    if new_status not in allowed:
        raise AppError(
            status.HTTP_400_BAD_REQUEST,
            "INVALID_STATUS_TRANSITION",
            f"Cannot transition order from {order.status} to {new_status}",
        )
    prev = order.status
    order.status = new_status
    if new_status == "REJECTED" and reason:
        order.rejection_reason = reason
    if new_status in {"CANCELLED", "REJECTED"}:
        release_order_reservations(db, order, actor, reason or f"Order {new_status.lower()}")
    elif new_status == "DELIVERED":
        commit_order_reservations(db, order, actor)

    db.add(OrderStatusHistory(
        order_id=order.id,
        previous_status=prev,
        new_status=new_status,
        updated_by_user_id=actor.id if actor else None,
        reason=reason,
    ))
    log_audit(db, actor, "ORDER_STATUS_UPDATED", "ORDER", order.id, {"from": prev, "to": new_status, "reason": reason})
    return order


def create_order_from_cart(
    db: Session,
    customer: Customer,
    actor: User,
    address_id: int,
    payment_method: str,
    coupon_code: str | None = None,
    delivery_instructions: str | None = None,
    idempotency_key: str | None = None,
) -> Order:
    if payment_method not in {"COD", "RAZORPAY_UPI", "RAZORPAY_CARD"}:
        raise AppError(status.HTTP_400_BAD_REQUEST, "INVALID_PAYMENT_METHOD", "Unsupported payment method")

    if idempotency_key:
        existing_order = (
            db.query(Order)
            .options(joinedload(Order.items), joinedload(Order.status_history))
            .filter(Order.idempotency_key == idempotency_key, Order.customer_id == customer.id)
            .first()
        )
        if existing_order:
            return existing_order

    address = (
        db.query(CustomerAddress)
        .filter(
            CustomerAddress.id == address_id,
            CustomerAddress.customer_id == customer.id,
            CustomerAddress.is_deleted == False,
        )
        .first()
    )
    if not address:
        raise AppError(status.HTTP_404_NOT_FOUND, "ADDRESS_NOT_FOUND", "Selected delivery address not found")
    validate_hyderabad_address(address.city, address.postal_code)

    with critical_transaction(db):
        cart = (
            db.query(Cart)
            .options(joinedload(Cart.items).joinedload(CartItem.product))
            .filter(Cart.customer_id == customer.id)
            .first()
        )
        if not cart or not cart.items:
            raise AppError(status.HTTP_400_BAD_REQUEST, "EMPTY_CART", "Your shopping cart is empty")

        settings_row = db.query(BusinessSetting).first()
        delivery_fee_cfg = settings_row.delivery_charge if settings_row else Decimal("40.00")
        free_threshold = settings_row.free_delivery_threshold if settings_row else Decimal("699.00")
        min_order_val = settings_row.min_order_value if settings_row else Decimal("199.00")
        tax_rate = settings_row.tax_rate_percent if settings_row else Decimal("5.00")

        subtotal = Decimal("0.00")
        line_entries: list[tuple[Product, int, Decimal, Decimal, Inventory]] = []

        for ci in cart.items:
            prod = ci.product
            if not prod or prod.is_deleted or not prod.is_active:
                raise AppError(status.HTTP_400_BAD_REQUEST, "PRODUCT_UNAVAILABLE", "One or more products are unavailable")

            inv_query = db.query(Inventory).filter(Inventory.product_id == prod.id)
            if not settings.is_sqlite:
                inv_query = inv_query.with_for_update()
            inv = inv_query.first()
            available = inv.available_quantity if inv else 0
            if ci.quantity > available:
                raise AppError(
                    status.HTTP_409_CONFLICT,
                    "INSUFFICIENT_STOCK",
                    f"Insufficient stock for {prod.name}. Available: {available}",
                )

            unit_price = prod.discount_price if (prod.discount_price is not None and prod.discount_price < prod.price) else prod.price
            line_total = (unit_price * ci.quantity).quantize(Decimal("0.01"))
            subtotal += line_total
            line_entries.append((prod, ci.quantity, unit_price, line_total, inv))

        if subtotal < min_order_val:
            raise AppError(
                status.HTTP_400_BAD_REQUEST,
                "MIN_ORDER_NOT_MET",
                f"Minimum order value is ₹{min_order_val}",
            )

        delivery_charge = Decimal("0.00") if subtotal >= free_threshold else delivery_fee_cfg
        discount_amount = Decimal("0.00")
        applied_coupon = None
        if coupon_code:
            applied_coupon, discount_amount = compute_coupon_discount(db, coupon_code, customer.id, subtotal, delivery_charge)
            if applied_coupon.discount_type == "FREE_DELIVERY":
                delivery_charge = Decimal("0.00")
                discount_amount = Decimal("0.00")

        taxable_amount = max(Decimal("0.00"), subtotal - discount_amount)
        tax_amount = (taxable_amount * tax_rate / Decimal("100")).quantize(Decimal("0.01"))
        total_amount = (taxable_amount + delivery_charge + tax_amount).quantize(Decimal("0.01"))

        addr_snapshot = json.dumps({
            "label": address.label,
            "recipient_name": address.recipient_name,
            "recipient_phone": address.recipient_phone,
            "line1": address.line1,
            "line2": address.line2,
            "landmark": address.landmark,
            "city": address.city,
            "state": address.state,
            "postal_code": address.postal_code,
        })

        order_number = f"VRD-{datetime.now(timezone.utc).strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
        qr_token = f"VRD-QR-{uuid.uuid4().hex[:12].upper()}"
        initial_status = "ORDER_CONFIRMED" if payment_method == "COD" else "ORDER_PLACED"

        order = Order(
            order_number=order_number,
            customer_id=customer.id,
            idempotency_key=idempotency_key,
            status=initial_status,
            payment_method=payment_method,
            payment_status="PENDING",
            subtotal_amount=subtotal,
            discount_amount=discount_amount,
            delivery_charge=delivery_charge,
            tax_amount=tax_amount,
            total_amount=total_amount,
            currency="INR",
            coupon_code=applied_coupon.code if applied_coupon else None,
            shipping_address_snapshot=addr_snapshot,
            delivery_instructions=delivery_instructions or address.delivery_instructions,
            delivery_qr_token=qr_token,
        )
        db.add(order)
        db.flush()

        for prod, qty, uprice, ltotal, inv in line_entries:
            db.add(OrderItem(
                order_id=order.id,
                product_id=prod.id,
                product_name=prod.name,
                product_unit=prod.unit,
                unit_price=uprice,
                quantity=qty,
                line_total=ltotal,
            ))
            prev_avail = inv.available_quantity
            inv.reserved_quantity += qty
            db.add(StockReservation(
                product_id=prod.id,
                order_id=order.id,
                quantity=qty,
                status="ACTIVE",
                expires_at=datetime.now(timezone.utc) + timedelta(minutes=30),
            ))
            db.add(InventoryMovement(
                product_id=prod.id,
                movement_type="RESERVE",
                quantity_delta=-qty,
                previous_quantity=prev_avail,
                new_quantity=inv.available_quantity,
                reference_type="ORDER",
                reference_id=order.id,
                reason=f"Reserved for order {order_number}",
                created_by_user_id=actor.id,
            ))

        db.add(OrderStatusHistory(
            order_id=order.id,
            previous_status=None,
            new_status="ORDER_PLACED",
            updated_by_user_id=actor.id,
            reason="Order placed by customer",
        ))
        if initial_status == "ORDER_CONFIRMED":
            db.add(OrderStatusHistory(
                order_id=order.id,
                previous_status="ORDER_PLACED",
                new_status="ORDER_CONFIRMED",
                updated_by_user_id=actor.id,
                reason="COD order confirmed automatically",
            ))

        if applied_coupon:
            applied_coupon.used_count += 1
            db.add(CouponRedemption(
                coupon_id=applied_coupon.id,
                customer_id=customer.id,
                order_id=order.id,
                discount_applied=discount_amount,
            ))

        provider = "COD" if payment_method == "COD" else "RAZORPAY"
        payment = Payment(
            transaction_ref=f"TXN-{uuid.uuid4().hex[:10].upper()}",
            order_id=order.id,
            customer_id=customer.id,
            payment_method=payment_method,
            provider=provider,
            amount=total_amount,
            currency="INR",
            status="PENDING",
            reconciliation_status="UNRECONCILED",
        )
        db.add(payment)
        db.flush()

        db.add(FinancialLedger(
            order_id=order.id,
            payment_id=payment.id,
            entry_type="SALE_RECEIVABLE",
            amount=total_amount,
            description=f"Receivable for order {order_number} ({payment_method})",
            created_by_user_id=actor.id,
        ))

        db.add(Notification(
            user_id=actor.id,
            title=f"Order {order_number} Placed",
            message=f"Thank you! Your order of ₹{total_amount} is {initial_status.replace('_', ' ').lower()}.",
            category="ORDER",
            link=f"/orders/{order.id}",
        ))

        # Notify Owner & Operations Managers so new buyer orders surface immediately
        from app.models import Role, UserRole
        mgr_users = (
            db.query(User)
            .join(UserRole, UserRole.user_id == User.id)
            .join(Role, Role.id == UserRole.role_id)
            .filter(Role.name.in_(["OWNER", "SUPER_ADMIN", "OPERATIONS_MANAGER"]), User.is_active == True)
            .all()
        )
        for mu in mgr_users:
            db.add(Notification(
                user_id=mu.id,
                title=f"New Buyer Order: {order_number}",
                message=f"{actor.full_name} placed a {payment_method} order of ₹{total_amount}.",
                category="ORDER",
                link="/owner",
            ))

        # Clear cart
        for ci in list(cart.items):
            db.delete(ci)

        log_audit(db, actor, "ORDER_CREATED", "ORDER", order.id, {"order_number": order_number, "total": str(total_amount)})
        db.commit()
        db.refresh(order)
        invoice_html = generate_invoice_html(order, actor.full_name)
        send_email_via_resend(
            actor.email,
            f"Verdora Invoice & Delivery QR: {order_number}",
            invoice_html,
        )
        return order

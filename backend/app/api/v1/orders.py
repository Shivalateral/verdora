import json
import uuid
from fastapi import APIRouter, Depends, Header, Query, Response, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, joinedload
from app.api.deps import get_current_customer, get_current_user
from app.core.database import get_db
from app.core.exceptions import AppError
from app.api.v1.catalog import _serialize_product
from app.models import (
    Customer,
    CustomerComplaint,
    Order,
    Payment,
    Product,
    ProductReview,
    User,
    WishlistItem,
)
from app.core.realtime import order_ws_manager
from app.services.email_service import generate_invoice_html, send_email_with_status
from app.services.order_service import create_order_from_cart

router = APIRouter(tags=["Orders & Customer"])


class CheckoutRequest(BaseModel):
    address_id: int
    payment_method: str = Field(pattern="^(COD|RAZORPAY_UPI|RAZORPAY_CARD)$")
    coupon_code: str | None = None
    delivery_instructions: str | None = None


class CancelRequest(BaseModel):
    reason: str = Field(min_length=5, max_length=500)


class ReviewCreateRequest(BaseModel):
    product_id: int
    order_id: int
    rating: int = Field(ge=1, le=5)
    title: str | None = Field(default=None, max_length=150)
    comment: str | None = Field(default=None, max_length=1000)


class ComplaintCreateRequest(BaseModel):
    order_id: int | None = None
    category: str = Field(default="GENERAL_ENQUIRY", max_length=50)
    subject: str = Field(min_length=4, max_length=200)
    description: str = Field(min_length=10, max_length=2000)


def serialize_order(o: Order, db: Session | None = None, *, include_customer: bool = False) -> dict:
    payment = db.query(Payment).filter(Payment.order_id == o.id).first() if db else None
    assigned_partner = None
    customer_info = None
    if db:
        from app.models import DeliveryAssignment, DeliveryPartner
        da = db.query(DeliveryAssignment).options(joinedload(DeliveryAssignment.partner).joinedload(DeliveryPartner.user)).filter(DeliveryAssignment.order_id == o.id).first()
        if da and da.partner and da.partner.user:
            assigned_partner = {
                "partner_id": da.partner.id,
                "full_name": da.partner.user.full_name,
                "email": da.partner.user.email,
                "assignment_status": da.status,
            }
        if include_customer:
            cust = db.query(Customer).options(joinedload(Customer.user)).filter(Customer.id == o.customer_id).first()
            if cust and cust.user:
                customer_info = {
                    "full_name": cust.user.full_name,
                    "email": cust.user.email,
                    "mobile": cust.user.mobile,
                    "is_verified": bool(getattr(cust.user, "is_verified", True)),
                }
    data = {
        "id": o.id,
        "order_number": o.order_number,
        "customer_id": o.customer_id,
        "status": o.status,
        "payment_method": o.payment_method,
        "payment_status": o.payment_status,
        "subtotal_amount": float(o.subtotal_amount),
        "discount_amount": float(o.discount_amount),
        "delivery_charge": float(o.delivery_charge),
        "tax_amount": float(o.tax_amount),
        "total_amount": float(o.total_amount),
        "currency": o.currency,
        "coupon_code": o.coupon_code,
        "shipping_address": json.loads(o.shipping_address_snapshot),
        "delivery_instructions": o.delivery_instructions,
        "cancellation_requested": o.cancellation_requested,
        "cancellation_reason": o.cancellation_reason,
        "rejection_reason": o.rejection_reason,
        "delivery_qr_token": o.delivery_qr_token,
        "assigned_partner": assigned_partner,
        "created_at": o.created_at.isoformat(),
        "is_demo_data": o.is_demo_data,
        "items": [
            {
                "id": it.id,
                "product_id": it.product_id,
                "product_name": it.product_name,
                "product_unit": it.product_unit,
                "unit_price": float(it.unit_price),
                "quantity": it.quantity,
                "line_total": float(it.line_total),
            }
            for it in o.items
        ],
        "status_history": [
            {
                "previous_status": sh.previous_status,
                "new_status": sh.new_status,
                "reason": sh.reason,
                "created_at": sh.created_at.isoformat(),
            }
            for sh in o.status_history
        ],
        "payment": {
            "id": payment.id,
            "transaction_ref": payment.transaction_ref,
            "provider": payment.provider,
            "status": payment.status,
            "reconciliation_status": payment.reconciliation_status,
        } if payment else None,
    }
    if include_customer and customer_info:
        data["customer"] = customer_info
    return data


@router.post("/orders/checkout", status_code=status.HTTP_201_CREATED)
def checkout(
    payload: CheckoutRequest,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    customer: Customer = Depends(get_current_customer),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    is_duplicate = False
    if idempotency_key:
        existing_check = (
            db.query(Order.id)
            .filter(Order.idempotency_key == idempotency_key, Order.customer_id == customer.id)
            .first()
        )
        is_duplicate = existing_check is not None

    order = create_order_from_cart(
        db=db,
        customer=customer,
        actor=user,
        address_id=payload.address_id,
        payment_method=payload.payment_method,
        coupon_code=payload.coupon_code,
        delivery_instructions=payload.delivery_instructions,
        idempotency_key=idempotency_key,
    )
    order = (
        db.query(Order)
        .options(joinedload(Order.items), joinedload(Order.status_history))
        .filter(Order.id == order.id)
        .first()
    )
    serialized = serialize_order(order, db)
    if not is_duplicate:
        # Emit minimal non-PII event; clients fetch full authorized details via REST
        order_ws_manager.publish_sync(
            "order_created",
            {
                "order_id": order.id,
                "order_number": order.order_number,
                "status": order.status,
                "payment_method": order.payment_method,
                "total_amount": float(order.total_amount),
                "customer_name": user.full_name,
            },
            notify_staff=True,
            customer_user_id=user.id,
        )
    return {"success": True, "order": serialized, "duplicate_prevented": is_duplicate}


@router.get("/orders")
def list_my_orders(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    customer: Customer = Depends(get_current_customer),
    db: Session = Depends(get_db),
):
    q = (
        db.query(Order)
        .options(joinedload(Order.items), joinedload(Order.status_history))
        .filter(Order.customer_id == customer.id)
        .order_by(Order.created_at.desc())
    )
    total = q.count()
    orders = q.offset((page - 1) * page_size).limit(page_size).all()
    return {
        "success": True,
        "items": [serialize_order(o, db) for o in orders],
        "pagination": {"page": page, "page_size": page_size, "total": total},
    }


@router.get("/orders/{order_id}")
def get_my_order_detail(order_id: int, customer: Customer = Depends(get_current_customer), db: Session = Depends(get_db)):
    order = (
        db.query(Order)
        .options(joinedload(Order.items), joinedload(Order.status_history))
        .filter(Order.id == order_id, Order.customer_id == customer.id)
        .first()
    )
    if not order:
        raise AppError(status.HTTP_404_NOT_FOUND, "ORDER_NOT_FOUND", "Order not found")
    return {"success": True, "order": serialize_order(order, db)}


@router.get("/orders/{order_id}/invoice")
def download_my_order_invoice(
    order_id: int,
    customer: Customer = Depends(get_current_customer),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    order = (
        db.query(Order)
        .options(joinedload(Order.items), joinedload(Order.status_history))
        .filter(Order.id == order_id, Order.customer_id == customer.id)
        .first()
    )
    if not order:
        raise AppError(status.HTTP_404_NOT_FOUND, "ORDER_NOT_FOUND", "Order not found")
    html = generate_invoice_html(order, user.full_name)
    return Response(
        content=html,
        media_type="text/html",
        headers={"Content-Disposition": f'attachment; filename="Verdora-Invoice-{order.order_number}.html"'},
    )


@router.post("/orders/{order_id}/resend-invoice")
def resend_my_order_invoice(
    order_id: int,
    customer: Customer = Depends(get_current_customer),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    order = (
        db.query(Order)
        .options(joinedload(Order.items), joinedload(Order.status_history))
        .filter(Order.id == order_id, Order.customer_id == customer.id)
        .first()
    )
    if not order:
        raise AppError(status.HTTP_404_NOT_FOUND, "ORDER_NOT_FOUND", "Order not found")
    html = generate_invoice_html(order, user.full_name)
    sent, detail = send_email_with_status(
        user.email,
        f"Verdora Invoice & Delivery QR: {order.order_number}",
        html,
    )
    if not sent:
        raise AppError(status.HTTP_400_BAD_REQUEST, "EMAIL_DELIVERY_BLOCKED", detail)
    return {"success": True, "message": detail}


@router.post("/orders/{order_id}/cancel-request")
def request_order_cancellation(
    order_id: int,
    payload: CancelRequest,
    customer: Customer = Depends(get_current_customer),
    db: Session = Depends(get_db),
):
    order = db.query(Order).filter(Order.id == order_id, Order.customer_id == customer.id).first()
    if not order:
        raise AppError(status.HTTP_404_NOT_FOUND, "ORDER_NOT_FOUND", "Order not found")
    if order.status in {"OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED", "REJECTED"}:
        raise AppError(
            status.HTTP_400_BAD_REQUEST,
            "CANCELLATION_NOT_ELIGIBLE",
            f"Order in status {order.status} is not eligible for cancellation",
        )
    order.cancellation_requested = True
    order.cancellation_reason = payload.reason
    db.commit()
    return {"success": True, "message": "Cancellation request submitted for review"}


@router.post("/reviews", status_code=status.HTTP_201_CREATED)
def create_review(payload: ReviewCreateRequest, customer: Customer = Depends(get_current_customer), db: Session = Depends(get_db)):
    order = (
        db.query(Order)
        .options(joinedload(Order.items))
        .filter(Order.id == payload.order_id, Order.customer_id == customer.id)
        .first()
    )
    if not order or order.status != "DELIVERED":
        raise AppError(status.HTTP_400_BAD_REQUEST, "REVIEW_NOT_ELIGIBLE", "You can only review products from delivered orders")
    if not any(i.product_id == payload.product_id for i in order.items):
        raise AppError(status.HTTP_400_BAD_REQUEST, "PRODUCT_NOT_IN_ORDER", "Product was not part of this order")

    review = ProductReview(
        product_id=payload.product_id,
        customer_id=customer.id,
        order_id=order.id,
        rating=payload.rating,
        title=payload.title,
        comment=payload.comment,
        is_verified_purchase=True,
    )
    db.add(review)
    db.commit()
    return {"success": True, "review_id": review.id}


@router.get("/complaints")
def list_my_complaints(customer: Customer = Depends(get_current_customer), db: Session = Depends(get_db)):
    items = (
        db.query(CustomerComplaint)
        .filter(CustomerComplaint.customer_id == customer.id)
        .order_by(CustomerComplaint.created_at.desc())
        .all()
    )
    return {
        "success": True,
        "items": [
            {
                "id": c.id,
                "ticket_number": c.ticket_number,
                "order_id": c.order_id,
                "category": c.category,
                "subject": c.subject,
                "description": c.description,
                "status": c.status,
                "resolution_notes": c.resolution_notes,
                "created_at": c.created_at.isoformat(),
            }
            for c in items
        ],
    }


@router.post("/complaints", status_code=status.HTTP_201_CREATED)
def create_complaint(payload: ComplaintCreateRequest, customer: Customer = Depends(get_current_customer), db: Session = Depends(get_db)):
    if payload.order_id:
        order = db.query(Order).filter(Order.id == payload.order_id, Order.customer_id == customer.id).first()
        if not order:
            raise AppError(status.HTTP_404_NOT_FOUND, "ORDER_NOT_FOUND", "Referenced order not found")
    ticket = CustomerComplaint(
        ticket_number=f"TKT-{uuid.uuid4().hex[:6].upper()}",
        customer_id=customer.id,
        order_id=payload.order_id,
        category=payload.category,
        subject=payload.subject,
        description=payload.description,
        status="OPEN",
    )
    db.add(ticket)
    db.commit()
    db.refresh(ticket)
    return {"success": True, "ticket_number": ticket.ticket_number, "id": ticket.id}


@router.get("/wishlist")
def list_wishlist(customer: Customer = Depends(get_current_customer), db: Session = Depends(get_db)):
    rows = (
        db.query(WishlistItem)
        .options(
            joinedload(WishlistItem.product).joinedload(Product.category),
            joinedload(WishlistItem.product).joinedload(Product.images),
            joinedload(WishlistItem.product).joinedload(Product.inventory),
        )
        .filter(WishlistItem.customer_id == customer.id)
        .order_by(WishlistItem.created_at.desc())
        .all()
    )
    items = [_serialize_product(r.product) for r in rows if r.product and not r.product.is_deleted and r.product.is_active]
    return {"success": True, "items": items}


@router.post("/wishlist/{product_id}", status_code=status.HTTP_201_CREATED)
def add_to_wishlist(product_id: int, customer: Customer = Depends(get_current_customer), db: Session = Depends(get_db)):
    prod = db.query(Product).filter(Product.id == product_id, Product.is_deleted == False, Product.is_active == True).first()
    if not prod:
        raise AppError(status.HTTP_404_NOT_FOUND, "PRODUCT_NOT_FOUND", "Product not found")
    existing = db.query(WishlistItem).filter(WishlistItem.customer_id == customer.id, WishlistItem.product_id == product_id).first()
    if not existing:
        db.add(WishlistItem(customer_id=customer.id, product_id=product_id))
        db.commit()
    return {"success": True}


@router.delete("/wishlist/{product_id}")
def remove_from_wishlist(product_id: int, customer: Customer = Depends(get_current_customer), db: Session = Depends(get_db)):
    existing = db.query(WishlistItem).filter(WishlistItem.customer_id == customer.id, WishlistItem.product_id == product_id).first()
    if existing:
        db.delete(existing)
        db.commit()
    return {"success": True}

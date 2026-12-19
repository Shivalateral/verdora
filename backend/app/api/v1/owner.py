import os
from datetime import datetime, timedelta, timezone
from decimal import Decimal
import uuid
from fastapi import APIRouter, Depends, File, Query, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload
from app.api.deps import log_audit, require_permissions, require_roles
from app.api.v1.orders import serialize_order
from app.core.cache import cache
from app.core.database import get_db
from app.core.exceptions import AppError
from app.core.realtime import order_ws_manager
from app.models import (
    AuditLog,
    BusinessSetting,
    Coupon,
    Customer,
    CustomerComplaint,
    DeliveryPartner,
    FinancialLedger,
    Inventory,
    InventoryMovement,
    Order,
    Payment,
    Product,
    ProductCategory,
    ProductImage,
    Refund,
    User,
)
from app.services.order_service import transition_order_status

router = APIRouter(prefix="/owner", tags=["Owner Control Center"])


class OrderStatusUpdateRequest(BaseModel):
    new_status: str
    reason: str | None = None


class CancellationDecisionRequest(BaseModel):
    approve: bool
    reason: str | None = None


class ReconcilePaymentRequest(BaseModel):
    action: str = Field(pattern="^(VERIFY_COD_COLLECTION|RECONCILE_PROVIDER|FLAG_DISCREPANCY)$")
    notes: str = Field(min_length=3, max_length=500)


class RefundDecisionRequest(BaseModel):
    action: str = Field(pattern="^(APPROVE_AND_PROCESS|REJECT)$")


class ProductCreateRequest(BaseModel):
    category_id: int
    name: str = Field(min_length=2, max_length=200)
    sku: str = Field(min_length=2, max_length=80)
    short_description: str | None = None
    description: str | None = None
    price: Decimal = Field(gt=0)
    discount_price: Decimal | None = Field(default=None, gt=0)
    unit: str = "500g"
    origin: str | None = None
    initial_stock: int = Field(default=25, ge=0)
    low_stock_threshold: int = Field(default=10, ge=1)
    image_url: str | None = None
    is_featured: bool = False
    is_trending: bool = False
    is_seasonal: bool = False


class ProductUpdateRequest(BaseModel):
    name: str | None = None
    short_description: str | None = None
    description: str | None = None
    price: Decimal | None = None
    discount_price: Decimal | None = None
    unit: str | None = None
    is_active: bool | None = None
    is_featured: bool | None = None
    is_trending: bool | None = None
    is_seasonal: bool | None = None


class BusinessSettingsUpdateRequest(BaseModel):
    business_name: str | None = None
    tagline: str | None = None
    logo_url: str | None = None
    support_email: str | None = None
    support_phone: str | None = None
    address: str | None = None
    delivery_charge: Decimal | None = None
    min_order_value: Decimal | None = None
    free_delivery_threshold: Decimal | None = None
    tax_rate_percent: Decimal | None = None
    default_low_stock_threshold: int | None = None
    cancellation_policy: str | None = None
    refund_policy: str | None = None
    business_hours: str | None = None
    notifications_enabled: bool | None = None


class CouponCreateRequest(BaseModel):
    code: str = Field(min_length=3, max_length=50)
    title: str
    description: str | None = None
    discount_type: str = Field(pattern="^(PERCENTAGE|FLAT|FREE_DELIVERY)$")
    discount_value: Decimal = Field(ge=0)
    max_discount_amount: Decimal | None = None
    min_order_amount: Decimal = Field(default=Decimal("0.00"), ge=0)
    first_order_only: bool = False
    usage_limit: int | None = None


@router.get("/overview", dependencies=[Depends(require_roles("OWNER", "SUPER_ADMIN", "OPERATIONS_MANAGER"))])
def owner_overview(db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)

    orders = db.query(Order).all()
    payments = db.query(Payment).all()
    refunds = db.query(Refund).filter(Refund.status == "PROCESSED").all()

    total_orders = len(orders)
    todays_orders = sum(1 for o in orders if (o.created_at.replace(tzinfo=timezone.utc) if o.created_at.tzinfo is None else o.created_at) >= today_start)
    pending_orders = sum(1 for o in orders if o.status in {"ORDER_PLACED"})
    confirmed_orders = sum(1 for o in orders if o.status in {"ORDER_CONFIRMED", "ORDER_ACCEPTED"})
    processing_orders = sum(1 for o in orders if o.status in {"PREPARING", "READY_FOR_DISPATCH", "ASSIGNED_TO_DELIVERY_PARTNER", "OUT_FOR_DELIVERY"})
    completed_orders = sum(1 for o in orders if o.status == "DELIVERED")
    cancelled_orders = sum(1 for o in orders if o.status in {"CANCELLED", "REJECTED"})

    non_cancelled = [o for o in orders if o.status not in {"CANCELLED", "REJECTED"}]
    gross_sales = sum((o.subtotal_amount for o in non_cancelled), Decimal("0.00"))
    discounts = sum((o.discount_amount for o in non_cancelled), Decimal("0.00"))
    delivery_revenue = sum((o.delivery_charge for o in non_cancelled), Decimal("0.00"))
    refunds_total = sum((r.amount for r in refunds), Decimal("0.00"))
    net_revenue = sum((o.total_amount for o in non_cancelled), Decimal("0.00")) - refunds_total

    successful_collections = sum((p.amount for p in payments if p.status in {"CAPTURED", "COLLECTED"}), Decimal("0.00"))
    pending_receivables = sum((p.amount for p in payments if p.status == "PENDING"), Decimal("0.00"))

    total_customers = db.query(Customer).count()
    active_customers = db.query(Customer).filter(Customer.account_status == "ACTIVE").count()
    total_products = db.query(Product).filter(Product.is_deleted == False).count()
    low_stock_products = (
        db.query(Inventory)
        .filter((Inventory.stock_quantity - Inventory.reserved_quantity) <= Inventory.low_stock_threshold)
        .count()
    )

    return {
        "success": True,
        "metrics": {
            "total_orders": total_orders,
            "todays_orders": todays_orders,
            "pending_orders": pending_orders,
            "confirmed_orders": confirmed_orders,
            "processing_orders": processing_orders,
            "completed_orders": completed_orders,
            "cancelled_orders": cancelled_orders,
            "total_customers": total_customers,
            "active_customers": active_customers,
            "total_products": total_products,
            "low_stock_products": low_stock_products,
            "gross_sales": float(gross_sales),
            "discounts": float(discounts),
            "delivery_revenue": float(delivery_revenue),
            "refunds": float(refunds_total),
            "net_revenue": float(net_revenue),
            "successful_collections": float(successful_collections),
            "pending_receivables": float(pending_receivables),
            "currency": "INR",
        },
    }


@router.get("/orders", dependencies=[Depends(require_roles("OWNER", "SUPER_ADMIN", "OPERATIONS_MANAGER", "DELIVERY_MANAGER", "SUPPORT_STAFF"))])
def owner_list_orders(
    status_filter: str | None = Query(default=None),
    search: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=30, ge=1, le=100),
    db: Session = Depends(get_db),
):
    q = db.query(Order).options(joinedload(Order.items), joinedload(Order.status_history)).order_by(Order.created_at.desc())
    if status_filter:
        q = q.filter(Order.status == status_filter)
    if search:
        q = q.filter(Order.order_number.ilike(f"%{search.strip()}%"))
    total = q.count()
    items = q.offset((page - 1) * page_size).limit(page_size).all()
    return {"success": True, "items": [serialize_order(o, db, include_customer=True) for o in items], "total": total}


@router.post("/orders/{order_id}/status")
def owner_update_order_status(
    order_id: int,
    payload: OrderStatusUpdateRequest,
    actor: User = Depends(require_roles("OWNER", "SUPER_ADMIN", "OPERATIONS_MANAGER")),
    db: Session = Depends(get_db),
):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise AppError(status.HTTP_404_NOT_FOUND, "ORDER_NOT_FOUND", "Order not found")
    transition_order_status(db, order, payload.new_status, actor, payload.reason)
    db.commit()
    cust = db.query(Customer).filter(Customer.id == order.customer_id).first()
    from app.models import DeliveryAssignment
    da = db.query(DeliveryAssignment).filter(DeliveryAssignment.order_id == order.id).first()
    order_ws_manager.publish_sync(
        "order_updated",
        {"order_id": order.id, "order_number": order.order_number, "status": order.status},
        notify_staff=True,
        customer_user_id=cust.user_id if cust else None,
        partner_id=da.delivery_partner_id if da else None,
    )
    return {"success": True, "order_status": order.status}


@router.post("/orders/{order_id}/cancellation-decision")
def owner_cancellation_decision(
    order_id: int,
    payload: CancellationDecisionRequest,
    actor: User = Depends(require_roles("OWNER", "SUPER_ADMIN", "OPERATIONS_MANAGER")),
    db: Session = Depends(get_db),
):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise AppError(status.HTTP_404_NOT_FOUND, "ORDER_NOT_FOUND", "Order not found")
    if payload.approve:
        transition_order_status(db, order, "CANCELLED", actor, payload.reason or "Cancellation approved by management")
    else:
        order.cancellation_requested = False
        log_audit(db, actor, "CANCELLATION_REJECTED", "ORDER", order.id, {"reason": payload.reason})
    db.commit()
    cust = db.query(Customer).filter(Customer.id == order.customer_id).first()
    order_ws_manager.publish_sync(
        "order_updated",
        {"order_id": order.id, "order_number": order.order_number, "status": order.status},
        notify_staff=True,
        customer_user_id=cust.user_id if cust else None,
    )
    return {"success": True, "status": order.status}


@router.post("/orders/{order_id}/generate-qr")
def owner_generate_order_qr(
    order_id: int,
    actor: User = Depends(require_roles("OWNER", "SUPER_ADMIN", "OPERATIONS_MANAGER")),
    db: Session = Depends(get_db),
):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise AppError(status.HTTP_404_NOT_FOUND, "ORDER_NOT_FOUND", "Order not found")
    if not order.delivery_qr_token:
        order.delivery_qr_token = f"VRD-QR-{uuid.uuid4().hex[:12].upper()}"
        log_audit(db, actor, "ORDER_QR_GENERATED", "ORDER", order.id)
        db.commit()
        cust = db.query(Customer).filter(Customer.id == order.customer_id).first()
        order_ws_manager.publish_sync(
            "order_updated",
            {"order_id": order.id, "order_number": order.order_number, "status": order.status, "qr_generated": True},
            notify_staff=True,
            customer_user_id=cust.user_id if cust else None,
        )
    from app.services.email_service import generate_qr_base64
    return {
        "success": True,
        "order_id": order.id,
        "order_number": order.order_number,
        "delivery_qr_token": order.delivery_qr_token,
        "qr_image_data_uri": generate_qr_base64(order.delivery_qr_token),
    }


class VerifyPartnerDecisionRequest(BaseModel):
    action: str = Field(pattern="^(APPROVE|REJECT)$")
    notes: str | None = None


@router.get("/delivery-partners/applications", dependencies=[Depends(require_roles("OWNER", "SUPER_ADMIN", "DELIVERY_MANAGER"))])
def owner_list_partner_applications(db: Session = Depends(get_db)):
    partners = db.query(DeliveryPartner).options(joinedload(DeliveryPartner.user)).order_by(DeliveryPartner.created_at.desc()).all()
    return {
        "success": True,
        "items": [
            {
                "id": p.id,
                "user_id": p.user_id,
                "full_name": p.user.full_name,
                "email": p.user.email,
                "mobile": p.user.mobile,
                "vehicle_type": p.vehicle_type,
                "vehicle_number": p.vehicle_number,
                "service_zone": p.service_zone,
                "photo_url": p.photo_url,
                "document_url": p.document_url,
                "verification_status": p.verification_status,
                "otp_verified": p.otp_verified,
                "is_available": p.is_available,
                "completed_deliveries": p.completed_deliveries,
                "created_at": p.created_at.isoformat(),
            }
            for p in partners
        ],
    }


@router.post("/delivery-partners/{partner_id}/verify")
def owner_verify_partner(
    partner_id: int,
    payload: VerifyPartnerDecisionRequest,
    actor: User = Depends(require_roles("OWNER", "SUPER_ADMIN", "DELIVERY_MANAGER")),
    db: Session = Depends(get_db),
):
    partner = db.query(DeliveryPartner).options(joinedload(DeliveryPartner.user)).filter(DeliveryPartner.id == partner_id).first()
    if not partner:
        raise AppError(status.HTTP_404_NOT_FOUND, "PARTNER_NOT_FOUND", "Delivery partner not found")
    if payload.action == "APPROVE":
        partner.verification_status = "APPROVED"
        partner.is_available = True
        partner.user.is_active = True
    else:
        partner.verification_status = "REJECTED"
        partner.is_available = False
    log_audit(db, actor, f"DELIVERY_PARTNER_{payload.action}", "DELIVERY_PARTNER", partner.id, {"notes": payload.notes})
    db.commit()
    return {"success": True, "verification_status": partner.verification_status}


@router.get("/transactions", dependencies=[Depends(require_roles("OWNER", "SUPER_ADMIN"))])
def owner_transactions(
    status_filter: str | None = Query(default=None),
    method: str | None = Query(default=None),
    search: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    q = db.query(Payment).order_by(Payment.created_at.desc())
    if status_filter:
        q = q.filter(Payment.status == status_filter)
    if method:
        q = q.filter(Payment.payment_method == method)
    if search:
        q = q.filter(Payment.transaction_ref.ilike(f"%{search.strip()}%"))
    payments = q.limit(100).all()
    refunds = db.query(Refund).order_by(Refund.created_at.desc()).limit(50).all()
    return {
        "success": True,
        "transactions": [
            {
                "id": p.id,
                "transaction_ref": p.transaction_ref,
                "order_id": p.order_id,
                "customer_id": p.customer_id,
                "payment_method": p.payment_method,
                "amount": float(p.amount),
                "currency": p.currency,
                "provider": p.provider,
                "provider_order_id": p.provider_order_id,
                "provider_payment_id": p.provider_payment_id,
                "status": p.status,
                "reconciliation_status": p.reconciliation_status,
                "verified_at": p.verified_at.isoformat() if p.verified_at else None,
                "collected_at": p.collected_at.isoformat() if p.collected_at else None,
                "created_at": p.created_at.isoformat(),
                "is_demo_data": p.is_demo_data,
            }
            for p in payments
        ],
        "refunds": [
            {
                "id": r.id,
                "order_id": r.order_id,
                "payment_id": r.payment_id,
                "amount": float(r.amount),
                "reason": r.reason,
                "status": r.status,
                "created_at": r.created_at.isoformat(),
            }
            for r in refunds
        ],
    }


@router.post("/transactions/{payment_id}/reconcile")
def reconcile_payment(
    payment_id: int,
    payload: ReconcilePaymentRequest,
    actor: User = Depends(require_roles("OWNER", "SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    payment = db.query(Payment).filter(Payment.id == payment_id).first()
    if not payment:
        raise AppError(status.HTTP_404_NOT_FOUND, "PAYMENT_NOT_FOUND", "Payment not found")

    if payload.action == "VERIFY_COD_COLLECTION":
        if payment.provider != "COD":
            raise AppError(status.HTTP_400_BAD_REQUEST, "NOT_COD", "Only COD payments can be marked as cash collected")
        payment.status = "COLLECTED"
        payment.reconciliation_status = "VERIFIED"
        payment.collected_at = datetime.now(timezone.utc)
        payment.verified_by_user_id = actor.id
        payment.verified_at = datetime.now(timezone.utc)
        payment.notes = payload.notes
        order = db.query(Order).filter(Order.id == payment.order_id).first()
        if order:
            order.payment_status = "COLLECTED"
        db.add(FinancialLedger(
            order_id=payment.order_id,
            payment_id=payment.id,
            entry_type="PAYMENT_COLLECTED",
            amount=payment.amount,
            description=f"COD collection verified: {payload.notes}",
            created_by_user_id=actor.id,
        ))
    elif payload.action == "RECONCILE_PROVIDER":
        if payment.status != "CAPTURED":
            raise AppError(
                status.HTTP_400_BAD_REQUEST,
                "UNVERIFIED_ONLINE_PAYMENT",
                "Cannot reconcile an online payment that has not been captured and signature-verified by provider",
            )
        payment.reconciliation_status = "VERIFIED"
        payment.verified_by_user_id = actor.id
        payment.verified_at = datetime.now(timezone.utc)
        payment.notes = payload.notes
    elif payload.action == "FLAG_DISCREPANCY":
        payment.reconciliation_status = "DISCREPANCY"
        payment.notes = payload.notes

    log_audit(db, actor, f"PAYMENT_{payload.action}", "PAYMENT", payment.id, {"notes": payload.notes})
    db.commit()
    return {"success": True, "status": payment.status, "reconciliation_status": payment.reconciliation_status}


@router.post("/refunds/{refund_id}/decision")
def decide_refund(
    refund_id: int,
    payload: RefundDecisionRequest,
    actor: User = Depends(require_roles("OWNER", "SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    refund = db.query(Refund).filter(Refund.id == refund_id).first()
    if not refund:
        raise AppError(status.HTTP_404_NOT_FOUND, "REFUND_NOT_FOUND", "Refund not found")
    if payload.action == "APPROVE_AND_PROCESS":
        refund.status = "PROCESSED"
        refund.approved_by_user_id = actor.id
        refund.processed_at = datetime.now(timezone.utc)
        payment = db.query(Payment).filter(Payment.id == refund.payment_id).first()
        if payment:
            payment.status = "REFUNDED"
        db.add(FinancialLedger(
            order_id=refund.order_id,
            payment_id=refund.payment_id,
            entry_type="REFUND_DEBIT",
            amount=-refund.amount,
            description=f"Refund processed: {refund.reason}",
            created_by_user_id=actor.id,
        ))
    else:
        refund.status = "REJECTED"
        refund.approved_by_user_id = actor.id
    log_audit(db, actor, f"REFUND_{payload.action}", "REFUND", refund.id)
    db.commit()
    return {"success": True, "status": refund.status}


PRODUCT_UPLOAD_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(__file__)))), "uploads", "products")
os.makedirs(PRODUCT_UPLOAD_DIR, exist_ok=True)

PRODUCT_IMAGE_LIBRARY = {
    "tomato": "https://images.unsplash.com/photo-1592924357228-91a4daadcfea?auto=format&fit=crop&w=900&q=80",
    "onion": "https://images.unsplash.com/photo-1618512496248-a07fe83aa8cb?auto=format&fit=crop&w=900&q=80",
    "potato": "https://images.unsplash.com/photo-1518977676601-b53f82aba655?auto=format&fit=crop&w=900&q=80",
    "spinach": "https://images.unsplash.com/photo-1576045057995-568f588f82fb?auto=format&fit=crop&w=900&q=80",
    "palak": "https://images.unsplash.com/photo-1576045057995-568f588f82fb?auto=format&fit=crop&w=900&q=80",
    "carrot": "https://images.unsplash.com/photo-1598170845058-32b9d6a5da37?auto=format&fit=crop&w=900&q=80",
    "broccoli": "https://images.unsplash.com/photo-1459411621453-7b03977f4bfc?auto=format&fit=crop&w=900&q=80",
    "capsicum": "https://images.unsplash.com/photo-1563565375-f3fdfdbefa83?auto=format&fit=crop&w=900&q=80",
    "pepper": "https://images.unsplash.com/photo-1596040033229-a9821ebd058d?auto=format&fit=crop&w=900&q=80",
    "chilli": "https://images.unsplash.com/photo-1588252303782-cb80119abd6d?auto=format&fit=crop&w=900&q=80",
    "coriander": "https://images.unsplash.com/photo-1592921870789-04563d55041c?auto=format&fit=crop&w=900&q=80",
    "apple": "https://images.unsplash.com/photo-1560806887-1e4cd0b6cbd6?auto=format&fit=crop&w=900&q=80",
    "banana": "https://images.unsplash.com/photo-1571771894821-ce9b6c11b08e?auto=format&fit=crop&w=900&q=80",
    "mango": "https://images.unsplash.com/photo-1553279768-865429fa0078?auto=format&fit=crop&w=900&q=80",
    "orange": "https://images.unsplash.com/photo-1547514701-42782101795e?auto=format&fit=crop&w=900&q=80",
    "lemon": "https://images.unsplash.com/photo-1590502593747-42a996133562?auto=format&fit=crop&w=900&q=80",
    "grape": "https://images.unsplash.com/photo-1537640538966-79f369143f8f?auto=format&fit=crop&w=900&q=80",
    "chicken": "https://images.unsplash.com/photo-1604503468506-a8da13d82791?auto=format&fit=crop&w=900&q=80",
    "mutton": "https://images.unsplash.com/photo-1603048297172-c92544798d5a?auto=format&fit=crop&w=900&q=80",
    "fish": "https://images.unsplash.com/photo-1510130387422-82bed34b37e9?auto=format&fit=crop&w=900&q=80",
    "egg": "https://images.unsplash.com/photo-1582722872445-44dc5f7e3c8f?auto=format&fit=crop&w=900&q=80",
    "milk": "https://images.unsplash.com/photo-1550583724-b2692b85b150?auto=format&fit=crop&w=900&q=80",
    "paneer": "https://images.unsplash.com/photo-1631452180519-c014fe946bc7?auto=format&fit=crop&w=900&q=80",
    "curd": "https://images.unsplash.com/photo-1571212515416-fef01fc43637?auto=format&fit=crop&w=900&q=80",
    "dahi": "https://images.unsplash.com/photo-1571212515416-fef01fc43637?auto=format&fit=crop&w=900&q=80",
    "yogurt": "https://images.unsplash.com/photo-1571212515416-fef01fc43637?auto=format&fit=crop&w=900&q=80",
    "ghee": "https://images.unsplash.com/photo-1615485290382-441e4d049cb5?auto=format&fit=crop&w=900&q=80",
    "butter": "https://images.unsplash.com/photo-1589985270826-4b7bb135bc9d?auto=format&fit=crop&w=900&q=80",
    "cheese": "https://images.unsplash.com/photo-1486297678162-eb2a19b0a32d?auto=format&fit=crop&w=900&q=80",
    "rice": "https://images.unsplash.com/photo-1586201375761-83865001e31c?auto=format&fit=crop&w=900&q=80",
    "oil": "https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?auto=format&fit=crop&w=900&q=80",
    "honey": "https://images.unsplash.com/photo-1587049352846-4a222e784d38?auto=format&fit=crop&w=900&q=80",
    "bread": "https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=900&q=80",
    "coffee": "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=900&q=80",
    "tea": "https://images.unsplash.com/photo-1544787219-7f47ccb76574?auto=format&fit=crop&w=900&q=80",
    "dal": "https://images.unsplash.com/photo-1585994192741-e1f84980f813?auto=format&fit=crop&w=900&q=80",
    "flour": "https://images.unsplash.com/photo-1574323347407-f5e1ad6d020b?auto=format&fit=crop&w=900&q=80",
    "atta": "https://images.unsplash.com/photo-1574323347407-f5e1ad6d020b?auto=format&fit=crop&w=900&q=80",
}

CATEGORY_FALLBACK_IMAGES = {
    1: "https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=900&q=80",
    2: "https://images.unsplash.com/photo-1607623814075-e51df1bdc82f?auto=format&fit=crop&w=900&q=80",
    3: "https://images.unsplash.com/photo-1628088062854-d1870b4553da?auto=format&fit=crop&w=900&q=80",
    4: "https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=900&q=80",
}


def _auto_select_product_image(name: str, category_id: int) -> str:
    lower = (name or "").lower()
    for kw, url in PRODUCT_IMAGE_LIBRARY.items():
        if kw in lower:
            return url
    return CATEGORY_FALLBACK_IMAGES.get(category_id, CATEGORY_FALLBACK_IMAGES[4])


class CategoryCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str | None = None
    image_url: str | None = None


class SuggestImageRequest(BaseModel):
    name: str
    category_id: int = 1


@router.post("/categories", status_code=status.HTTP_201_CREATED)
def owner_create_category(
    payload: CategoryCreateRequest,
    actor: User = Depends(require_roles("OWNER", "SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    slug = payload.name.lower().strip().replace(" ", "-").replace("&", "and")
    existing = db.query(ProductCategory).filter(ProductCategory.slug == slug).first()
    if existing:
        raise AppError(status.HTTP_409_CONFLICT, "CATEGORY_EXISTS", "Category already exists")
    img = payload.image_url or _auto_select_product_image(payload.name, 4)
    cat = ProductCategory(name=payload.name.strip(), slug=slug, description=payload.description, image_url=img)
    db.add(cat)
    log_audit(db, actor, "CATEGORY_CREATED", "CATEGORY", slug, {"name": payload.name})
    db.commit()
    db.refresh(cat)
    cache.delete_prefix("catalog:")
    return {"success": True, "category": {"id": cat.id, "name": cat.name, "slug": cat.slug, "image_url": cat.image_url}}


@router.post("/products/upload-image")
def owner_upload_product_image(
    file: UploadFile = File(...),
    actor: User = Depends(require_roles("OWNER", "SUPER_ADMIN")),
):
    ext = os.path.splitext(file.filename or "")[1] or ".jpg"
    safe_name = f"prod_{uuid.uuid4().hex[:12]}{ext}"
    dest = os.path.join(PRODUCT_UPLOAD_DIR, safe_name)
    with open(dest, "wb") as f:
        f.write(file.file.read())
    return {"success": True, "image_url": f"/uploads/products/{safe_name}"}


@router.post("/products/suggest-image")
def owner_suggest_product_image(
    payload: SuggestImageRequest,
    actor: User = Depends(require_roles("OWNER", "SUPER_ADMIN")),
):
    return {"success": True, "image_url": _auto_select_product_image(payload.name, payload.category_id)}


@router.post("/products", status_code=status.HTTP_201_CREATED)
def owner_create_product(
    payload: ProductCreateRequest,
    actor: User = Depends(require_roles("OWNER", "SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    slug = payload.name.lower().replace(" ", "-").replace("&", "and") + f"-{uuid.uuid4().hex[:4]}"
    prod = Product(
        category_id=payload.category_id,
        name=payload.name,
        slug=slug,
        sku=payload.sku,
        short_description=payload.short_description,
        description=payload.description,
        price=payload.price,
        discount_price=payload.discount_price,
        unit=payload.unit,
        origin=payload.origin,
        is_featured=payload.is_featured,
        is_trending=payload.is_trending,
        is_seasonal=payload.is_seasonal,
    )
    db.add(prod)
    db.flush()
    final_img_url = payload.image_url.strip() if payload.image_url and payload.image_url.strip() else _auto_select_product_image(payload.name, payload.category_id)
    db.add(ProductImage(product_id=prod.id, image_url=final_img_url, alt_text=prod.name, is_primary=True))
    db.add(Inventory(product_id=prod.id, stock_quantity=payload.initial_stock, low_stock_threshold=payload.low_stock_threshold))
    db.add(InventoryMovement(
        product_id=prod.id, movement_type="RESTOCK", quantity_delta=payload.initial_stock,
        previous_quantity=0, new_quantity=payload.initial_stock, reason="Initial product creation", created_by_user_id=actor.id,
    ))
    log_audit(db, actor, "PRODUCT_CREATED", "PRODUCT", prod.id, {"sku": prod.sku, "image_url": final_img_url})
    db.commit()
    cache.delete_prefix("catalog:")
    return {"success": True, "product_id": prod.id, "slug": prod.slug, "image_url": final_img_url}


@router.patch("/products/{product_id}")
def owner_update_product(
    product_id: int,
    payload: ProductUpdateRequest,
    actor: User = Depends(require_roles("OWNER", "SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    prod = db.query(Product).filter(Product.id == product_id, Product.is_deleted == False).first()
    if not prod:
        raise AppError(status.HTTP_404_NOT_FOUND, "PRODUCT_NOT_FOUND", "Product not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(prod, k, v)
    log_audit(db, actor, "PRODUCT_UPDATED", "PRODUCT", prod.id)
    db.commit()
    cache.delete_prefix("catalog:")
    return {"success": True}


@router.get("/customers", dependencies=[Depends(require_roles("OWNER", "SUPER_ADMIN", "OPERATIONS_MANAGER", "SUPPORT_STAFF"))])
def owner_list_customers(search: str | None = Query(default=None), db: Session = Depends(get_db)):
    q = db.query(Customer).join(User, User.id == Customer.user_id)
    if search:
        term = f"%{search.strip()}%"
        q = q.filter((User.full_name.ilike(term)) | (User.email.ilike(term)))
    customers = q.limit(100).all()
    items = []
    for c in customers:
        order_count = db.query(Order).filter(Order.customer_id == c.id).count()
        total_spent = db.query(func.coalesce(func.sum(Order.total_amount), 0)).filter(Order.customer_id == c.id, Order.status != "CANCELLED").scalar()
        items.append({
            "id": c.id,
            "user_id": c.user_id,
            "full_name": c.user.full_name,
            "email": c.user.email,
            "mobile": c.user.mobile,
            "account_status": c.account_status,
            "loyalty_points": c.loyalty_points,
            "order_count": order_count,
            "total_spent": float(total_spent or 0),
        })
    return {"success": True, "items": items}


@router.get("/analytics", dependencies=[Depends(require_roles("OWNER", "SUPER_ADMIN", "OPERATIONS_MANAGER"))])
def owner_analytics(db: Session = Depends(get_db)):
    orders = db.query(Order).options(joinedload(Order.items)).all()
    payments = db.query(Payment).all()

    by_method: dict[str, float] = {}
    for p in payments:
        by_method[p.payment_method] = by_method.get(p.payment_method, 0.0) + float(p.amount)

    by_status: dict[str, int] = {}
    daily_map: dict[str, dict] = {}
    for o in orders:
        by_status[o.status] = by_status.get(o.status, 0) + 1
        day = o.created_at.strftime("%Y-%m-%d")
        if day not in daily_map:
            daily_map[day] = {"date": day, "orders": 0, "order_value": 0.0}
        daily_map[day]["orders"] += 1
        if o.status not in {"CANCELLED", "REJECTED"}:
            daily_map[day]["order_value"] += float(o.total_amount)

    daily_series = sorted(daily_map.values(), key=lambda x: x["date"])

    return {
        "success": True,
        "analytics": {
            "daily_series": daily_series,
            "payment_method_distribution": [{"method": k, "amount": round(v, 2)} for k, v in by_method.items()],
            "order_status_breakdown": [{"status": k, "count": v} for k, v in by_status.items()],
        },
    }


@router.put("/settings")
def update_business_settings(
    payload: BusinessSettingsUpdateRequest,
    actor: User = Depends(require_roles("OWNER", "SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    s = db.query(BusinessSetting).first()
    if not s:
        s = BusinessSetting()
        db.add(s)
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(s, k, v)
    log_audit(db, actor, "SETTINGS_UPDATED", "BUSINESS_SETTING", s.id)
    db.commit()
    return {"success": True}


@router.post("/coupons", status_code=status.HTTP_201_CREATED)
def owner_create_coupon(
    payload: CouponCreateRequest,
    actor: User = Depends(require_roles("OWNER", "SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    c = Coupon(
        code=payload.code.strip().upper(),
        title=payload.title,
        description=payload.description,
        discount_type=payload.discount_type,
        discount_value=payload.discount_value,
        max_discount_amount=payload.max_discount_amount,
        min_order_amount=payload.min_order_amount,
        first_order_only=payload.first_order_only,
        usage_limit=payload.usage_limit,
        expires_at=datetime.now(timezone.utc) + timedelta(days=90),
    )
    db.add(c)
    log_audit(db, actor, "COUPON_CREATED", "COUPON", c.code)
    db.commit()
    return {"success": True, "coupon_id": c.id}


@router.get("/audit-logs", dependencies=[Depends(require_roles("OWNER", "SUPER_ADMIN"))])
def owner_audit_logs(db: Session = Depends(get_db)):
    logs = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(100).all()
    return {
        "success": True,
        "items": [
            {
                "id": l.id,
                "actor_email": l.actor_email,
                "action": l.action,
                "entity_type": l.entity_type,
                "entity_id": l.entity_id,
                "details_json": l.details_json,
                "created_at": l.created_at.isoformat(),
            }
            for l in logs
        ],
    }

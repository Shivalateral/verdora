from datetime import datetime, timezone
from decimal import Decimal
from fastapi import APIRouter, Depends, status
from pydantic import BaseModel
from sqlalchemy.orm import Session
from app.api.deps import get_current_customer
from app.core.database import get_db
from app.core.exceptions import AppError
from app.models import Coupon, Customer, Order

router = APIRouter(prefix="/coupons", tags=["Coupons"])


class CouponValidateRequest(BaseModel):
    code: str
    subtotal: Decimal


def compute_coupon_discount(db: Session, code: str, customer_id: int, subtotal: Decimal, delivery_charge: Decimal) -> tuple[Coupon, Decimal]:
    coupon = db.query(Coupon).filter(Coupon.code == code.strip().upper(), Coupon.is_active == True).first()
    if not coupon:
        raise AppError(status.HTTP_404_NOT_FOUND, "COUPON_INVALID", "Coupon code is invalid or inactive")

    now = datetime.now(timezone.utc)
    if coupon.starts_at:
        starts = coupon.starts_at if coupon.starts_at.tzinfo else coupon.starts_at.replace(tzinfo=timezone.utc)
        if now < starts:
            raise AppError(status.HTTP_400_BAD_REQUEST, "COUPON_NOT_STARTED", "Coupon is not active yet")
    if coupon.expires_at:
        exp = coupon.expires_at if coupon.expires_at.tzinfo else coupon.expires_at.replace(tzinfo=timezone.utc)
        if now > exp:
            raise AppError(status.HTTP_400_BAD_REQUEST, "COUPON_EXPIRED", "Coupon has expired")
    if coupon.usage_limit is not None and coupon.used_count >= coupon.usage_limit:
        raise AppError(status.HTTP_400_BAD_REQUEST, "COUPON_LIMIT_REACHED", "Coupon usage limit reached")
    if subtotal < coupon.min_order_amount:
        raise AppError(status.HTTP_400_BAD_REQUEST, "MIN_ORDER_NOT_MET", f"Minimum order of ₹{coupon.min_order_amount} required")
    if coupon.first_order_only:
        prior_orders = db.query(Order).filter(Order.customer_id == customer_id, Order.status != "CANCELLED").count()
        if prior_orders > 0:
            raise AppError(status.HTTP_400_BAD_REQUEST, "FIRST_ORDER_ONLY", "This coupon is valid only on your first order")

    discount = Decimal("0.00")
    if coupon.discount_type == "PERCENTAGE":
        discount = (subtotal * coupon.discount_value / Decimal("100")).quantize(Decimal("0.01"))
        if coupon.max_discount_amount is not None:
            discount = min(discount, coupon.max_discount_amount)
    elif coupon.discount_type == "FLAT":
        discount = min(coupon.discount_value, subtotal)
    elif coupon.discount_type == "FREE_DELIVERY":
        discount = delivery_charge

    return coupon, discount


@router.get("")
def list_active_offers(db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    coupons = db.query(Coupon).filter(Coupon.is_active == True).all()
    items = []
    for c in coupons:
        if c.expires_at:
            exp = c.expires_at if c.expires_at.tzinfo else c.expires_at.replace(tzinfo=timezone.utc)
            if now > exp:
                continue
        items.append({
            "id": c.id,
            "code": c.code,
            "title": c.title,
            "description": c.description,
            "discount_type": c.discount_type,
            "discount_value": float(c.discount_value),
            "max_discount_amount": float(c.max_discount_amount) if c.max_discount_amount else None,
            "min_order_amount": float(c.min_order_amount),
            "first_order_only": c.first_order_only,
        })
    return {"success": True, "items": items}


@router.post("/validate")
def validate_coupon(payload: CouponValidateRequest, customer: Customer = Depends(get_current_customer), db: Session = Depends(get_db)):
    coupon, discount = compute_coupon_discount(db, payload.code, customer.id, payload.subtotal, Decimal("40.00"))
    return {
        "success": True,
        "coupon": {
            "code": coupon.code,
            "title": coupon.title,
            "discount_type": coupon.discount_type,
            "discount_amount": float(discount),
        },
    }

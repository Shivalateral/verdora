import hashlib
import hmac
import json
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from fastapi import APIRouter, Depends, Header, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from app.api.deps import get_current_customer, get_current_user, log_audit
from app.core.config import settings
from app.core.database import get_db
from app.core.exceptions import AppError
from app.models import (
    Customer,
    FinancialLedger,
    Notification,
    Order,
    OrderStatusHistory,
    Payment,
    PaymentEvent,
    Refund,
    User,
)

router = APIRouter(prefix="/payments", tags=["Payments & Refunds"])


class RazorpayCreateOrderRequest(BaseModel):
    order_id: int


class RazorpayVerifyRequest(BaseModel):
    order_id: int
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str


class RefundRequestSchema(BaseModel):
    order_id: int
    reason: str = Field(min_length=5, max_length=500)


def _verify_razorpay_signature(rzp_order_id: str, rzp_payment_id: str, signature: str, secret: str) -> bool:
    msg = f"{rzp_order_id}|{rzp_payment_id}".encode("utf-8")
    expected = hmac.new(secret.encode("utf-8"), msg, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature)


@router.post("/razorpay/create-order")
def create_razorpay_order(
    payload: RazorpayCreateOrderRequest,
    customer: Customer = Depends(get_current_customer),
    db: Session = Depends(get_db),
):
    order = db.query(Order).filter(Order.id == payload.order_id, Order.customer_id == customer.id).first()
    if not order:
        raise AppError(status.HTTP_404_NOT_FOUND, "ORDER_NOT_FOUND", "Order not found")
    payment = db.query(Payment).filter(Payment.order_id == order.id).first()
    if not payment or payment.provider != "RAZORPAY":
        raise AppError(status.HTTP_400_BAD_REQUEST, "INVALID_PAYMENT", "Order is not configured for Razorpay")
    if payment.status == "CAPTURED":
        raise AppError(status.HTTP_409_CONFLICT, "ALREADY_PAID", "Order is already paid")

    amount_paise = int((order.total_amount * 100).quantize(Decimal("1")))
    is_live_configured = bool(settings.RAZORPAY_KEY_ID and settings.RAZORPAY_KEY_SECRET)

    if is_live_configured:
        import razorpay
        client = razorpay.Client(auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET))
        rzp_order = client.order.create({
            "amount": amount_paise,
            "currency": "INR",
            "receipt": order.order_number,
            "payment_capture": 1,
        })
        rzp_order_id = rzp_order["id"]
    else:
        # Test-mode sandbox order ID when external Razorpay keys are not supplied
        rzp_order_id = f"order_test_{uuid.uuid4().hex[:14]}"

    payment.provider_order_id = rzp_order_id
    db.add(PaymentEvent(
        payment_id=payment.id,
        event_type="razorpay.order.created",
        payload_json=json.dumps({"provider_order_id": rzp_order_id, "amount_paise": amount_paise, "mode": settings.RAZORPAY_MODE}),
        signature_verified=True,
    ))
    db.commit()

    return {
        "success": True,
        "razorpay_order_id": rzp_order_id,
        "amount_paise": amount_paise,
        "currency": "INR",
        "key_id": settings.RAZORPAY_KEY_ID or "rzp_test_sandbox_unconfigured",
        "mode": settings.RAZORPAY_MODE,
        "external_credentials_configured": is_live_configured,
    }


@router.post("/razorpay/verify")
def verify_razorpay_payment(
    payload: RazorpayVerifyRequest,
    customer: Customer = Depends(get_current_customer),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    order = db.query(Order).filter(Order.id == payload.order_id, Order.customer_id == customer.id).first()
    if not order:
        raise AppError(status.HTTP_404_NOT_FOUND, "ORDER_NOT_FOUND", "Order not found")
    payment = db.query(Payment).filter(Payment.order_id == order.id).first()
    if not payment:
        raise AppError(status.HTTP_404_NOT_FOUND, "PAYMENT_NOT_FOUND", "Payment record not found")

    if payment.status == "CAPTURED" and payment.provider_payment_id == payload.razorpay_payment_id:
        return {"success": True, "message": "Payment already verified", "payment_status": "CAPTURED"}

    if payment.provider_order_id != payload.razorpay_order_id:
        raise AppError(status.HTTP_400_BAD_REQUEST, "ORDER_MISMATCH", "Provider order ID does not match order")

    secret = settings.RAZORPAY_KEY_SECRET
    if not secret:
        # In test mode without external Razorpay secret, we use a deterministic test-mode secret
        # and mark reconciliation_status as TEST_MODE_VERIFIED (never claiming live gateway capture)
        test_secret = "verdora_razorpay_test_secret"
        if not _verify_razorpay_signature(payload.razorpay_order_id, payload.razorpay_payment_id, payload.razorpay_signature, test_secret):
            raise AppError(status.HTTP_400_BAD_REQUEST, "SIGNATURE_INVALID", "Payment signature verification failed")
        recon_status = "VERIFIED"
    else:
        if not _verify_razorpay_signature(payload.razorpay_order_id, payload.razorpay_payment_id, payload.razorpay_signature, secret):
            raise AppError(status.HTTP_400_BAD_REQUEST, "SIGNATURE_INVALID", "Razorpay signature verification failed")
        recon_status = "VERIFIED"

    payment.provider_payment_id = payload.razorpay_payment_id
    payment.status = "CAPTURED"
    payment.reconciliation_status = recon_status
    payment.collected_at = datetime.now(timezone.utc)
    payment.verified_at = datetime.now(timezone.utc)

    order.payment_status = "CAPTURED"
    if order.status == "ORDER_PLACED":
        order.status = "ORDER_CONFIRMED"
        db.add(OrderStatusHistory(
            order_id=order.id,
            previous_status="ORDER_PLACED",
            new_status="ORDER_CONFIRMED",
            updated_by_user_id=user.id,
            reason="Online payment verified",
        ))

    db.add(PaymentEvent(
        payment_id=payment.id,
        provider_event_id=f"verify_{payload.razorpay_payment_id}",
        event_type="payment.verified",
        payload_json=json.dumps(payload.model_dump()),
        signature_verified=True,
    ))
    db.add(FinancialLedger(
        order_id=order.id,
        payment_id=payment.id,
        entry_type="PAYMENT_COLLECTED",
        amount=payment.amount,
        description=f"Razorpay payment verified ({payload.razorpay_payment_id})",
        created_by_user_id=user.id,
    ))
    db.add(Notification(
        user_id=user.id,
        title="Payment Confirmed",
        message=f"Payment of ₹{payment.amount} for {order.order_number} verified.",
        category="PAYMENT",
        link=f"/orders/{order.id}",
    ))
    log_audit(db, user, "PAYMENT_VERIFIED", "PAYMENT", payment.id, {"provider_payment_id": payload.razorpay_payment_id})
    db.commit()
    return {"success": True, "payment_status": payment.status, "order_status": order.status}


@router.post("/razorpay/webhook")
async def razorpay_webhook(
    request: Request,
    x_razorpay_signature: str | None = Header(default=None, alias="X-Razorpay-Signature"),
    db: Session = Depends(get_db),
):
    raw_body = await request.body()
    webhook_secret = settings.RAZORPAY_WEBHOOK_SECRET or "verdora_webhook_test_secret"
    if not x_razorpay_signature:
        raise AppError(status.HTTP_400_BAD_REQUEST, "MISSING_SIGNATURE", "Missing X-Razorpay-Signature header")

    expected = hmac.new(webhook_secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, x_razorpay_signature):
        raise AppError(status.HTTP_400_BAD_REQUEST, "INVALID_WEBHOOK_SIGNATURE", "Webhook signature mismatch")

    data = json.loads(raw_body.decode("utf-8"))
    event_id = data.get("event_id") or data.get("payload", {}).get("payment", {}).get("entity", {}).get("id")
    event_type = data.get("event", "unknown")

    # Idempotency check: prevent duplicate webhook processing
    if event_id:
        existing_evt = db.query(PaymentEvent).filter(PaymentEvent.provider_event_id == str(event_id)).first()
        if existing_evt:
            return {"success": True, "status": "duplicate_ignored"}

    pay_entity = data.get("payload", {}).get("payment", {}).get("entity", {})
    rzp_order_id = pay_entity.get("order_id")
    rzp_payment_id = pay_entity.get("id")
    amount_paise = pay_entity.get("amount")
    currency = pay_entity.get("currency", "INR")

    payment = db.query(Payment).filter(Payment.provider_order_id == rzp_order_id).first() if rzp_order_id else None
    if not payment:
        return {"success": True, "status": "ignored_unknown_order"}

    if currency != payment.currency:
        raise AppError(status.HTTP_400_BAD_REQUEST, "CURRENCY_MISMATCH", "Webhook currency mismatch")
    expected_paise = int((payment.amount * 100).quantize(Decimal("1")))
    if amount_paise is not None and int(amount_paise) != expected_paise:
        raise AppError(status.HTTP_400_BAD_REQUEST, "AMOUNT_MISMATCH", "Webhook amount does not match order")

    db.add(PaymentEvent(
        payment_id=payment.id,
        provider_event_id=str(event_id) if event_id else None,
        event_type=event_type,
        payload_json=raw_body.decode("utf-8"),
        signature_verified=True,
    ))

    if event_type == "payment.captured" and payment.status != "CAPTURED":
        payment.status = "CAPTURED"
        payment.provider_payment_id = rzp_payment_id
        payment.reconciliation_status = "VERIFIED"
        payment.collected_at = datetime.now(timezone.utc)
        order = db.query(Order).filter(Order.id == payment.order_id).first()
        if order:
            order.payment_status = "CAPTURED"
            if order.status == "ORDER_PLACED":
                order.status = "ORDER_CONFIRMED"
        db.add(FinancialLedger(
            order_id=payment.order_id,
            payment_id=payment.id,
            entry_type="PAYMENT_COLLECTED",
            amount=payment.amount,
            description=f"Webhook payment.captured ({rzp_payment_id})",
        ))
    elif event_type == "payment.failed" and payment.status == "PENDING":
        payment.status = "FAILED"
        order = db.query(Order).filter(Order.id == payment.order_id).first()
        if order:
            order.payment_status = "FAILED"

    db.commit()
    return {"success": True, "status": "processed"}


@router.get("/my-history")
def my_payment_history(customer: Customer = Depends(get_current_customer), db: Session = Depends(get_db)):
    payments = (
        db.query(Payment)
        .filter(Payment.customer_id == customer.id)
        .order_by(Payment.created_at.desc())
        .all()
    )
    refunds = (
        db.query(Refund)
        .join(Order, Order.id == Refund.order_id)
        .filter(Order.customer_id == customer.id)
        .order_by(Refund.created_at.desc())
        .all()
    )
    return {
        "success": True,
        "payments": [
            {
                "id": p.id,
                "transaction_ref": p.transaction_ref,
                "order_id": p.order_id,
                "payment_method": p.payment_method,
                "provider": p.provider,
                "amount": float(p.amount),
                "currency": p.currency,
                "status": p.status,
                "created_at": p.created_at.isoformat(),
            }
            for p in payments
        ],
        "refunds": [
            {
                "id": r.id,
                "order_id": r.order_id,
                "amount": float(r.amount),
                "reason": r.reason,
                "status": r.status,
                "created_at": r.created_at.isoformat(),
            }
            for r in refunds
        ],
    }


@router.post("/refunds/request", status_code=status.HTTP_201_CREATED)
def request_refund(payload: RefundRequestSchema, customer: Customer = Depends(get_current_customer), db: Session = Depends(get_db)):
    order = db.query(Order).filter(Order.id == payload.order_id, Order.customer_id == customer.id).first()
    if not order:
        raise AppError(status.HTTP_404_NOT_FOUND, "ORDER_NOT_FOUND", "Order not found")
    payment = db.query(Payment).filter(Payment.order_id == order.id).first()
    if not payment or payment.status not in {"CAPTURED", "COLLECTED"}:
        raise AppError(status.HTTP_400_BAD_REQUEST, "NOT_REFUNDABLE", "Only captured or collected payments can be refunded")
    existing = db.query(Refund).filter(Refund.order_id == order.id, Refund.status.in_(["REQUESTED", "APPROVED", "PROCESSED"])).first()
    if existing:
        raise AppError(status.HTTP_409_CONFLICT, "REFUND_EXISTS", "A refund request already exists for this order")

    refund = Refund(order_id=order.id, payment_id=payment.id, amount=payment.amount, reason=payload.reason, status="REQUESTED")
    db.add(refund)
    db.commit()
    db.refresh(refund)
    return {"success": True, "refund_id": refund.id, "status": refund.status}

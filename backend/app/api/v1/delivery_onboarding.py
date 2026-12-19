import os
import random
import uuid
from fastapi import APIRouter, Depends, File, Form, UploadFile, status
from pydantic import BaseModel
from sqlalchemy import or_
from sqlalchemy.orm import Session
from app.api.deps import log_audit
from app.core.config import settings
from app.core.database import get_db
from app.core.exceptions import AppError
from app.core.security import get_password_hash
from app.models import DeliveryPartner, Notification, Role, StaffProfile, User, UserRole

router = APIRouter(prefix="/delivery-onboarding", tags=["Delivery Partner Onboarding"])

UPLOAD_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(__file__)))), "uploads", "delivery_docs")
os.makedirs(UPLOAD_DIR, exist_ok=True)


class VerifyOtpRequest(BaseModel):
    email: str
    otp_code: str


def _save_upload(file: UploadFile, prefix: str) -> str:
    ext = os.path.splitext(file.filename or "")[1] or ".bin"
    safe_name = f"{prefix}_{uuid.uuid4().hex[:12]}{ext}"
    dest = os.path.join(UPLOAD_DIR, safe_name)
    content = file.file.read()
    with open(dest, "wb") as f:
        f.write(content)
    return f"/uploads/delivery_docs/{safe_name}"


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register_delivery_partner(
    full_name: str = Form(...),
    email: str = Form(...),
    mobile: str = Form(...),
    password: str = Form(...),
    vehicle_type: str = Form("Electric Scooter"),
    vehicle_number: str = Form(...),
    service_zone: str = Form("Banjara Hills & Jubilee Hills, Hyderabad"),
    photo: UploadFile = File(...),
    document: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    existing = db.query(User).filter(or_(User.email == email.lower(), User.mobile == mobile)).first()
    if existing:
        raise AppError(status.HTTP_409_CONFLICT, "USER_EXISTS", "An account with this email or mobile already exists")

    dp_role = db.query(Role).filter(Role.name == "DELIVERY_PARTNER").first()
    if not dp_role:
        raise AppError(status.HTTP_500_INTERNAL_SERVER_ERROR, "ROLE_MISSING", "Delivery partner role not found")

    photo_url = _save_upload(photo, "photo")
    doc_url = _save_upload(document, "doc")
    otp_code = f"{random.randint(100000, 999999)}"

    user = User(
        email=email.lower().strip(),
        mobile=mobile.strip(),
        full_name=full_name.strip(),
        password_hash=get_password_hash(password),
        is_active=True,
        is_verified=False,
    )
    db.add(user)
    db.flush()
    db.add(UserRole(user_id=user.id, role_id=dp_role.id))
    db.add(StaffProfile(
        user_id=user.id,
        employee_code=f"DP-{user.id:04d}",
        department="Fleet - Hyderabad",
        designation="Delivery Partner (Pending Verification)",
        is_active=False,
    ))
    partner = DeliveryPartner(
        user_id=user.id,
        vehicle_type=vehicle_type,
        vehicle_number=vehicle_number.upper(),
        service_zone=service_zone,
        photo_url=photo_url,
        document_url=doc_url,
        verification_status="PENDING_VERIFICATION",
        otp_verified=False,
        otp_code=otp_code,
        is_available=False,
    )
    db.add(partner)

    # Notify Owner & Super Admin of new delivery partner application
    owners = (
        db.query(User)
        .join(UserRole, UserRole.user_id == User.id)
        .join(Role, Role.id == UserRole.role_id)
        .filter(Role.name.in_(["OWNER", "SUPER_ADMIN", "DELIVERY_MANAGER"]))
        .all()
    )
    for ow in owners:
        db.add(Notification(
            user_id=ow.id,
            title=f"New Delivery Partner Application: {full_name}",
            message=f"{full_name} ({vehicle_number}) uploaded documents for Hyderabad verification.",
            category="DELIVERY",
            link="/owner",
        ))

    log_audit(db, user, "DELIVERY_PARTNER_APPLIED", "DELIVERY_PARTNER", user.id, {"zone": service_zone})
    db.commit()

    return {
        "success": True,
        "message": "Application submitted! Verify your OTP, then wait for Owner approval.",
        "email": user.email,
        "otp_mode": "TEST_MODE_OTP",
        "test_otp_code": otp_code if settings.APP_ENV != "production" else None,
    }


@router.post("/verify-otp")
def verify_delivery_otp(payload: VerifyOtpRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email.lower().strip()).first()
    if not user:
        raise AppError(status.HTTP_404_NOT_FOUND, "USER_NOT_FOUND", "Account not found")
    partner = db.query(DeliveryPartner).filter(DeliveryPartner.user_id == user.id).first()
    if not partner:
        raise AppError(status.HTTP_404_NOT_FOUND, "PARTNER_NOT_FOUND", "Delivery partner profile not found")
    if partner.otp_code != payload.otp_code.strip():
        raise AppError(status.HTTP_400_BAD_REQUEST, "INVALID_OTP", "Invalid OTP code")

    partner.otp_verified = True
    partner.otp_code = None
    user.is_verified = True
    log_audit(db, user, "DELIVERY_OTP_VERIFIED", "DELIVERY_PARTNER", partner.id)
    db.commit()
    return {"success": True, "message": "OTP verified! Your documents are now pending Owner approval."}

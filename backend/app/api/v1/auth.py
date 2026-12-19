from datetime import datetime, timezone
from decimal import Decimal
from fastapi import APIRouter, Depends, Request, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import or_
from sqlalchemy.orm import Session
from app.api.deps import get_current_user, get_user_roles_and_permissions, log_audit, rate_limit
from app.core.database import get_db
from app.core.exceptions import AppError
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    get_password_hash,
    verify_password,
)
from app.models import Customer, Notification, Role, User, UserRole
from app.services.email_service import send_email_via_resend

router = APIRouter(prefix="/auth", tags=["Authentication"])


class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=150)
    email: EmailStr
    mobile: str | None = Field(default=None, min_length=8, max_length=20)
    password: str = Field(min_length=8, max_length=128)


class LoginRequest(BaseModel):
    identifier: str = Field(min_length=3, max_length=255, description="Email or mobile number")
    password: str = Field(min_length=1, max_length=128)


class RefreshRequest(BaseModel):
    refresh_token: str


class ProfileUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=150)
    mobile: str | None = Field(default=None, min_length=8, max_length=20)


class PasswordChangeRequest(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


def _serialize_user(db: Session, user: User) -> dict:
    roles, perms = get_user_roles_and_permissions(db, user.id)
    return {
        "id": user.id,
        "email": user.email,
        "mobile": user.mobile,
        "full_name": user.full_name,
        "is_active": user.is_active,
        "is_verified": user.is_verified,
        "roles": roles,
        "permissions": sorted(perms),
        "is_demo_data": user.is_demo_data,
    }


@router.post("/register", status_code=status.HTTP_201_CREATED, dependencies=[Depends(rate_limit("auth_register", 20, 60))])
def register(payload: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    existing = db.query(User).filter(
        or_(User.email == payload.email.lower(), User.mobile == payload.mobile if payload.mobile else False)
    ).first()
    if existing:
        raise AppError(status.HTTP_409_CONFLICT, "USER_EXISTS", "An account with this email or mobile already exists")

    customer_role = db.query(Role).filter(Role.name == "CUSTOMER").first()
    if not customer_role:
        raise AppError(status.HTTP_500_INTERNAL_SERVER_ERROR, "ROLE_MISSING", "Customer role not initialized")

    user = User(
        email=payload.email.lower(),
        mobile=payload.mobile,
        full_name=payload.full_name.strip(),
        password_hash=get_password_hash(payload.password),
        is_active=True,
        is_verified=True,
    )
    db.add(user)
    db.flush()
    db.add(UserRole(user_id=user.id, role_id=customer_role.id))
    db.add(Customer(user_id=user.id))
    db.add(Notification(
        user_id=user.id,
        title="Welcome to Verdora",
        message="Your account is ready. Explore farm-fresh groceries delivered to your doorstep.",
        category="ACCOUNT",
    ))
    log_audit(db, user, "CUSTOMER_REGISTER", "USER", user.id, ip_address=request.client.host if request.client else None)
    db.commit()
    db.refresh(user)

    roles, _ = get_user_roles_and_permissions(db, user.id)
    access_token = create_access_token(str(user.id), {"roles": roles})
    refresh_token = create_refresh_token(str(user.id))
    send_email_via_resend(
        user.email,
        "Welcome to VERDORA — Your Buyer Account is Ready",
        f"<p>Hi {user.full_name},</p><p>Welcome to <strong>VERDORA</strong>! Your Hyderabad grocery buyer account ({user.email}) is now active.</p>",
    )
    return {
        "success": True,
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "user": _serialize_user(db, user),
    }


@router.post("/login", dependencies=[Depends(rate_limit("auth_login", 30, 60))])
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    ident = payload.identifier.strip()
    user = db.query(User).filter(
        or_(User.email == ident.lower(), User.mobile == ident),
        User.is_deleted == False,
    ).first()
    if not user or not verify_password(payload.password, user.password_hash):
        log_audit(
            db,
            user,
            "FAILED_LOGIN",
            "USER",
            user.id if user else ident,
            {"identifier": ident},
            ip_address=request.client.host if request.client else None,
            outcome="FAILURE",
        )
        db.commit()
        raise AppError(status.HTTP_401_UNAUTHORIZED, "INVALID_CREDENTIALS", "Invalid email/mobile or password")
    if not user.is_active:
        raise AppError(status.HTTP_403_FORBIDDEN, "ACCOUNT_DISABLED", "Your account has been disabled")

    user.last_login_at = datetime.now(timezone.utc)
    log_audit(db, user, "USER_LOGIN", "USER", user.id, ip_address=request.client.host if request.client else None)
    db.commit()

    roles, _ = get_user_roles_and_permissions(db, user.id)
    access_token = create_access_token(str(user.id), {"roles": roles})
    refresh_token = create_refresh_token(str(user.id))
    send_email_via_resend(
        user.email,
        "Welcome to VERDORA — Your Buyer Account is Ready",
        f"<p>Hi {user.full_name},</p><p>Welcome to <strong>VERDORA</strong>! Your Hyderabad grocery buyer account ({user.email}) is now active.</p>",
    )
    return {
        "success": True,
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "user": _serialize_user(db, user),
    }


@router.post("/refresh")
def refresh_token(payload: RefreshRequest, db: Session = Depends(get_db)):
    decoded = decode_token(payload.refresh_token)
    if not decoded or decoded.get("type") != "refresh":
        raise AppError(status.HTTP_401_UNAUTHORIZED, "INVALID_REFRESH_TOKEN", "Invalid or expired refresh token")
    user = db.query(User).filter(User.id == int(decoded["sub"]), User.is_active == True, User.is_deleted == False).first()
    if not user:
        raise AppError(status.HTTP_401_UNAUTHORIZED, "USER_NOT_FOUND", "User not found")
    roles, _ = get_user_roles_and_permissions(db, user.id)
    return {
        "success": True,
        "access_token": create_access_token(str(user.id), {"roles": roles}),
        "refresh_token": create_refresh_token(str(user.id)),
        "token_type": "bearer",
    }


@router.get("/me")
def get_me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return {"success": True, "user": _serialize_user(db, user)}


@router.patch("/profile")
def update_profile(payload: ProfileUpdateRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if payload.mobile is not None:
        dup = db.query(User).filter(User.mobile == payload.mobile, User.id != user.id).first()
        if dup:
            raise AppError(status.HTTP_409_CONFLICT, "MOBILE_IN_USE", "Mobile number already linked to another account")
        user.mobile = payload.mobile
    log_audit(db, user, "PROFILE_UPDATE", "USER", user.id)
    db.commit()
    return {"success": True, "user": _serialize_user(db, user)}


@router.post("/change-password")
def change_password(payload: PasswordChangeRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not verify_password(payload.current_password, user.password_hash):
        raise AppError(status.HTTP_400_BAD_REQUEST, "WRONG_PASSWORD", "Current password is incorrect")
    user.password_hash = get_password_hash(payload.new_password)
    log_audit(db, user, "PASSWORD_CHANGED", "USER", user.id)
    db.commit()
    return {"success": True, "message": "Password updated successfully"}


@router.post("/logout")
def logout(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    log_audit(db, user, "USER_LOGOUT", "USER", user.id)
    db.commit()
    return {"success": True, "message": "Logged out successfully"}

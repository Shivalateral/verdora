import json
from typing import Callable, Iterable
from fastapi import Depends, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session, joinedload
from app.core.cache import cache
from app.core.config import settings
from app.core.database import get_db
from app.core.exceptions import AppError
from app.core.security import decode_token
from app.models import AuditLog, Customer, DeliveryPartner, User, UserRole, Role, RolePermission, Permission

bearer_scheme = HTTPBearer(auto_error=False)


def get_user_roles_and_permissions(db: Session, user_id: int) -> tuple[list[str], set[str]]:
    rows = (
        db.query(Role.name, Permission.code)
        .join(UserRole, UserRole.role_id == Role.id)
        .outerjoin(RolePermission, RolePermission.role_id == Role.id)
        .outerjoin(Permission, Permission.id == RolePermission.permission_id)
        .filter(UserRole.user_id == user_id)
        .all()
    )
    roles = sorted({r[0] for r in rows if r[0]})
    perms = {r[1] for r in rows if r[1]}
    return roles, perms


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if not credentials or not credentials.credentials:
        raise AppError(status.HTTP_401_UNAUTHORIZED, "UNAUTHORIZED", "Authentication credentials required")
    payload = decode_token(credentials.credentials)
    if not payload or payload.get("type") != "access":
        raise AppError(status.HTTP_401_UNAUTHORIZED, "INVALID_TOKEN", "Invalid or expired access token")
    user_id = payload.get("sub")
    if not user_id:
        raise AppError(status.HTTP_401_UNAUTHORIZED, "INVALID_TOKEN", "Token missing subject")
    user = db.query(User).filter(User.id == int(user_id), User.is_deleted == False).first()
    if not user or not user.is_active:
        raise AppError(status.HTTP_401_UNAUTHORIZED, "INACTIVE_USER", "User account is inactive or not found")
    roles, perms = get_user_roles_and_permissions(db, user.id)
    user._cached_roles = roles  # type: ignore[attr-defined]
    user._cached_perms = perms  # type: ignore[attr-defined]
    return user


def get_optional_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User | None:
    if not credentials or not credentials.credentials:
        return None
    payload = decode_token(credentials.credentials)
    if not payload or payload.get("type") != "access":
        return None
    user_id = payload.get("sub")
    if not user_id:
        return None
    user = db.query(User).filter(User.id == int(user_id), User.is_deleted == False, User.is_active == True).first()
    if not user:
        return None
    roles, perms = get_user_roles_and_permissions(db, user.id)
    user._cached_roles = roles  # type: ignore[attr-defined]
    user._cached_perms = perms  # type: ignore[attr-defined]
    return user


def require_roles(*allowed_roles: str) -> Callable:
    def dependency(user: User = Depends(get_current_user)) -> User:
        user_roles: list[str] = getattr(user, "_cached_roles", [])
        if not any(r in allowed_roles for r in user_roles):
            raise AppError(
                status.HTTP_403_FORBIDDEN,
                "FORBIDDEN",
                f"Requires one of roles: {', '.join(allowed_roles)}",
            )
        return user
    return dependency


def require_permissions(*required_perms: str) -> Callable:
    def dependency(user: User = Depends(get_current_user)) -> User:
        user_perms: set[str] = getattr(user, "_cached_perms", set())
        user_roles: list[str] = getattr(user, "_cached_roles", [])
        if "SUPER_ADMIN" in user_roles:
            return user
        if not all(p in user_perms for p in required_perms):
            raise AppError(
                status.HTTP_403_FORBIDDEN,
                "FORBIDDEN",
                "You do not have permission to perform this action",
            )
        return user
    return dependency


def get_current_customer(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Customer:
    customer = db.query(Customer).filter(Customer.user_id == user.id).first()
    if not customer:
        raise AppError(status.HTTP_403_FORBIDDEN, "CUSTOMER_REQUIRED", "Customer profile required for this action")
    return customer


def get_current_delivery_partner(
    user: User = Depends(require_roles("DELIVERY_PARTNER")),
    db: Session = Depends(get_db),
) -> DeliveryPartner:
    partner = db.query(DeliveryPartner).filter(DeliveryPartner.user_id == user.id).first()
    if not partner:
        raise AppError(status.HTTP_403_FORBIDDEN, "PARTNER_REQUIRED", "Delivery partner profile not found")
    return partner


def rate_limit(scope: str, limit: int = 60, window_seconds: int = 60) -> Callable:
    def dependency(request: Request) -> None:
        if settings.APP_ENV == "test":
            return
        client_ip = request.client.host if request.client else "unknown"
        key = f"rl:{scope}:{client_ip}"
        count = cache.increment_rate_limit(key, window_seconds)
        if count > limit:
            raise AppError(status.HTTP_429_TOO_MANY_REQUESTS, "RATE_LIMITED", "Too many requests. Please slow down.")
    return dependency


def log_audit(
    db: Session,
    actor: User | None,
    action: str,
    entity_type: str,
    entity_id: str | int | None = None,
    details: dict | None = None,
    ip_address: str | None = None,
    outcome: str = "SUCCESS",
    correlation_id: str | None = None,
) -> None:
    entry = AuditLog(
        actor_user_id=actor.id if actor else None,
        actor_email=actor.email if actor else None,
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id) if entity_id is not None else None,
        outcome=outcome,
        correlation_id=correlation_id,
        details_json=json.dumps(details or {}, default=str),
        ip_address=ip_address,
    )
    db.add(entry)

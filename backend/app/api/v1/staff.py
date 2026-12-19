from datetime import datetime, timezone
from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, joinedload
from app.api.deps import get_current_delivery_partner, get_current_user, log_audit, require_roles
from app.api.v1.orders import serialize_order
from app.core.cache import cache
from app.core.database import get_db
from app.core.exceptions import AppError
from app.core.realtime import order_ws_manager
from app.models import (
    CustomerComplaint,
    DeliveryAssignment,
    DeliveryPartner,
    Inventory,
    InventoryMovement,
    Notification,
    Order,
    Payment,
    Product,
    Role,
    StaffProfile,
    User,
    UserRole,
)
from app.core.security import get_password_hash
from app.services.order_service import transition_order_status

router = APIRouter(tags=["Admin, Inventory, Delivery & Support"])


class StockAdjustRequest(BaseModel):
    product_id: int
    quantity_delta: int
    reason: str = Field(min_length=3, max_length=300)


class AssignDeliveryRequest(BaseModel):
    order_id: int
    delivery_partner_id: int


class DeliveryUpdateRequest(BaseModel):
    status: str = Field(pattern="^(ACCEPTED|PICKED_UP|OUT_FOR_DELIVERY|DELIVERED|ISSUE_REPORTED)$")
    issue_notes: str | None = None
    cod_collected: bool = False
    qr_token: str | None = None


class ComplaintUpdateRequest(BaseModel):
    status: str = Field(pattern="^(OPEN|IN_PROGRESS|ESCALATED|RESOLVED)$")
    resolution_notes: str | None = None
    internal_notes: str | None = None


class RoleAssignRequest(BaseModel):
    role_name: str


class CreateStaffUserRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=150)
    email: str = Field(min_length=5, max_length=255)
    mobile: str | None = Field(default=None, max_length=20)
    password: str = Field(min_length=8, max_length=128)
    role_name: str
    department: str = "Operations"


class UserStatusRequest(BaseModel):
    is_active: bool


class ProvisionOwnerRequest(BaseModel):
    full_name: str = Field(min_length=1, max_length=150)
    email: str = Field(min_length=3, max_length=255)
    mobile: str | None = Field(default=None, max_length=30)
    password: str = Field(min_length=6, max_length=128)
    provision_key: str = Field(min_length=1, max_length=120)


# ---------------- INVENTORY ----------------
@router.get("/inventory", dependencies=[Depends(require_roles("INVENTORY_MANAGER", "OWNER", "SUPER_ADMIN"))])
def list_inventory(low_stock_only: bool = False, db: Session = Depends(get_db)):
    rows = db.query(Inventory).join(Product, Product.id == Inventory.product_id).filter(Product.is_deleted == False).all()
    items = []
    for inv in rows:
        avail = inv.available_quantity
        is_low = avail <= inv.low_stock_threshold
        if low_stock_only and not is_low:
            continue
        items.append({
            "product_id": inv.product_id,
            "product_name": inv.product.name,
            "sku": inv.product.sku,
            "unit": inv.product.unit,
            "stock_quantity": inv.stock_quantity,
            "reserved_quantity": inv.reserved_quantity,
            "available_quantity": avail,
            "low_stock_threshold": inv.low_stock_threshold,
            "is_low_stock": is_low,
        })
    return {"success": True, "items": items}


@router.post("/inventory/adjust")
def adjust_inventory(
    payload: StockAdjustRequest,
    actor: User = Depends(require_roles("INVENTORY_MANAGER", "OWNER", "SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    inv = db.query(Inventory).filter(Inventory.product_id == payload.product_id).first()
    if not inv:
        raise AppError(status.HTTP_404_NOT_FOUND, "INVENTORY_NOT_FOUND", "Inventory record not found")
    new_qty = inv.stock_quantity + payload.quantity_delta
    if new_qty < inv.reserved_quantity:
        raise AppError(status.HTTP_400_BAD_REQUEST, "BELOW_RESERVED", f"Cannot reduce stock below reserved quantity ({inv.reserved_quantity})")
    prev = inv.stock_quantity
    inv.stock_quantity = new_qty
    db.add(InventoryMovement(
        product_id=inv.product_id,
        movement_type="RESTOCK" if payload.quantity_delta > 0 else "ADJUSTMENT",
        quantity_delta=payload.quantity_delta,
        previous_quantity=prev,
        new_quantity=new_qty,
        reason=payload.reason,
        created_by_user_id=actor.id,
    ))
    log_audit(db, actor, "INVENTORY_ADJUSTED", "INVENTORY", inv.product_id, {"delta": payload.quantity_delta, "reason": payload.reason})
    db.commit()
    cache.delete_prefix("catalog:")
    return {"success": True, "stock_quantity": inv.stock_quantity, "available_quantity": inv.available_quantity}


@router.get("/inventory/movements", dependencies=[Depends(require_roles("INVENTORY_MANAGER", "OWNER", "SUPER_ADMIN"))])
def list_inventory_movements(db: Session = Depends(get_db)):
    moves = db.query(InventoryMovement).order_by(InventoryMovement.created_at.desc()).limit(100).all()
    return {
        "success": True,
        "items": [
            {
                "id": m.id,
                "product_id": m.product_id,
                "movement_type": m.movement_type,
                "quantity_delta": m.quantity_delta,
                "previous_quantity": m.previous_quantity,
                "new_quantity": m.new_quantity,
                "reason": m.reason,
                "created_at": m.created_at.isoformat(),
            }
            for m in moves
        ],
    }


# ---------------- DELIVERY MANAGER & PARTNER ----------------
@router.get("/delivery/partners", dependencies=[Depends(require_roles("DELIVERY_MANAGER", "OWNER", "SUPER_ADMIN"))])
def list_delivery_partners(db: Session = Depends(get_db)):
    partners = (
        db.query(DeliveryPartner)
        .options(joinedload(DeliveryPartner.user))
        .filter(DeliveryPartner.verification_status == "APPROVED")
        .all()
    )
    return {
        "success": True,
        "items": [
            {
                "id": p.id,
                "user_id": p.user_id,
                "full_name": p.user.full_name,
                "mobile": p.user.mobile,
                "vehicle_type": p.vehicle_type,
                "vehicle_number": p.vehicle_number,
                "service_zone": p.service_zone,
                "is_available": p.is_available,
                "completed_deliveries": p.completed_deliveries,
            }
            for p in partners
        ],
    }


@router.post("/delivery/assign")
def assign_delivery(
    payload: AssignDeliveryRequest,
    actor: User = Depends(require_roles("DELIVERY_MANAGER", "OWNER", "SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    order = db.query(Order).filter(Order.id == payload.order_id).first()
    if not order:
        raise AppError(status.HTTP_404_NOT_FOUND, "ORDER_NOT_FOUND", "Order not found")
    partner = db.query(DeliveryPartner).filter(DeliveryPartner.id == payload.delivery_partner_id).first()
    if not partner:
        raise AppError(status.HTTP_404_NOT_FOUND, "PARTNER_NOT_FOUND", "Delivery partner not found")

    existing = db.query(DeliveryAssignment).filter(DeliveryAssignment.order_id == order.id).first()
    if existing:
        existing.delivery_partner_id = partner.id
        existing.assigned_by_user_id = actor.id
        existing.status = "ASSIGNED"
    else:
        db.add(DeliveryAssignment(
            order_id=order.id,
            delivery_partner_id=partner.id,
            assigned_by_user_id=actor.id,
            status="ASSIGNED",
        ))

    if order.status in {"ORDER_CONFIRMED", "ORDER_ACCEPTED", "PREPARING", "READY_FOR_DISPATCH"}:
        # Advance cleanly to ASSIGNED_TO_DELIVERY_PARTNER
        if order.status != "READY_FOR_DISPATCH":
            order.status = "READY_FOR_DISPATCH"
        transition_order_status(db, order, "ASSIGNED_TO_DELIVERY_PARTNER", actor, f"Assigned to partner #{partner.id}")

    db.add(Notification(
        user_id=partner.user_id,
        title=f"New Delivery Assigned: {order.order_number}",
        message="Please pick up the order from the Verdora dispatch hub.",
        category="DELIVERY",
        link="/delivery",
    ))
    db.commit()
    from app.models import Customer
    cust = db.query(Customer).filter(Customer.id == order.customer_id).first()
    order_ws_manager.publish_sync(
        "order_assigned",
        {"order_id": order.id, "order_number": order.order_number, "status": order.status, "partner_id": partner.id},
        notify_staff=True,
        customer_user_id=cust.user_id if cust else None,
        partner_id=partner.id,
    )
    return {"success": True}


@router.get("/delivery/my-assignments")
def partner_my_assignments(partner: DeliveryPartner = Depends(get_current_delivery_partner), db: Session = Depends(get_db)):
    assignments = (
        db.query(DeliveryAssignment)
        .options(joinedload(DeliveryAssignment.order).joinedload(Order.items), joinedload(DeliveryAssignment.order).joinedload(Order.status_history))
        .filter(DeliveryAssignment.delivery_partner_id == partner.id)
        .order_by(DeliveryAssignment.created_at.desc())
        .all()
    )
    return {
        "success": True,
        "items": [
            {
                "assignment_id": a.id,
                "status": a.status,
                "cod_collected": a.cod_collected,
                "issue_notes": a.issue_notes,
                "assigned_at": a.created_at.isoformat() if a.created_at else None,
                "delivered_at": a.delivered_at.isoformat() if a.delivered_at else None,
                "order": serialize_order(a.order, db),
            }
            for a in assignments
        ],
    }


@router.post("/delivery/my-assignments/{assignment_id}/update")
def partner_update_assignment(
    assignment_id: int,
    payload: DeliveryUpdateRequest,
    partner: DeliveryPartner = Depends(get_current_delivery_partner),
    actor: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if partner.verification_status != "APPROVED":
        raise AppError(status.HTTP_403_FORBIDDEN, "PARTNER_NOT_VERIFIED", "Your delivery partner account is pending Owner verification.")

    assignment = db.query(DeliveryAssignment).filter(
        DeliveryAssignment.id == assignment_id,
        DeliveryAssignment.delivery_partner_id == partner.id,
    ).first()
    if not assignment:
        raise AppError(status.HTTP_404_NOT_FOUND, "ASSIGNMENT_NOT_FOUND", "Delivery assignment not found")

    order = db.query(Order).filter(Order.id == assignment.order_id).first()

    if payload.status == "DELIVERED" and order:
        if not order.delivery_qr_token:
            raise AppError(
                status.HTTP_400_BAD_REQUEST,
                "QR_NOT_GENERATED",
                "This order does not have a delivery QR code yet. Ask the Owner to generate the QR code.",
            )
        submitted_qr = (payload.qr_token or "").strip().upper()
        expected_qr = order.delivery_qr_token.strip().upper()
        if not submitted_qr or submitted_qr != expected_qr:
            raise AppError(
                status.HTTP_400_BAD_REQUEST,
                "INVALID_QR_TOKEN",
                f"QR code does not match this order ({order.order_number}). Please scan the genuine buyer's QR.",
            )

    assignment.status = payload.status
    if payload.issue_notes:
        assignment.issue_notes = payload.issue_notes

    if payload.status == "OUT_FOR_DELIVERY" and order:
        transition_order_status(db, order, "OUT_FOR_DELIVERY", actor, "Partner out for delivery")
    elif payload.status == "DELIVERED" and order:
        if order.status != "OUT_FOR_DELIVERY":
            order.status = "OUT_FOR_DELIVERY"
        transition_order_status(db, order, "DELIVERED", actor, "Delivered & QR verified by partner")
        assignment.delivered_at = datetime.now(timezone.utc)
        partner.completed_deliveries += 1
        if payload.cod_collected and order.payment_method == "COD":
            assignment.cod_collected = True
            payment = db.query(Payment).filter(Payment.order_id == order.id).first()
            if payment:
                payment.notes = "COD reported collected by delivery partner; awaiting owner verification"

    db.commit()
    if order:
        from app.models import Customer
        cust = db.query(Customer).filter(Customer.id == order.customer_id).first()
        order_ws_manager.publish_sync(
            "order_updated",
            {"order_id": order.id, "order_number": order.order_number, "status": order.status, "assignment_status": assignment.status},
            notify_staff=True,
            customer_user_id=cust.user_id if cust else None,
            partner_id=partner.id,
        )
    return {"success": True, "assignment_status": assignment.status}


# ---------------- SUPPORT STAFF ----------------
@router.get("/support/complaints", dependencies=[Depends(require_roles("SUPPORT_STAFF", "OPERATIONS_MANAGER", "OWNER", "SUPER_ADMIN"))])
def list_all_complaints(db: Session = Depends(get_db)):
    items = db.query(CustomerComplaint).order_by(CustomerComplaint.created_at.desc()).all()
    return {
        "success": True,
        "items": [
            {
                "id": c.id,
                "ticket_number": c.ticket_number,
                "customer_id": c.customer_id,
                "order_id": c.order_id,
                "category": c.category,
                "subject": c.subject,
                "description": c.description,
                "status": c.status,
                "resolution_notes": c.resolution_notes,
                "internal_notes": c.internal_notes,
                "created_at": c.created_at.isoformat(),
            }
            for c in items
        ],
    }


@router.patch("/support/complaints/{complaint_id}")
def update_complaint(
    complaint_id: int,
    payload: ComplaintUpdateRequest,
    actor: User = Depends(require_roles("SUPPORT_STAFF", "OPERATIONS_MANAGER", "OWNER", "SUPER_ADMIN")),
    db: Session = Depends(get_db),
):
    c = db.query(CustomerComplaint).filter(CustomerComplaint.id == complaint_id).first()
    if not c:
        raise AppError(status.HTTP_404_NOT_FOUND, "TICKET_NOT_FOUND", "Support ticket not found")
    c.status = payload.status
    c.resolution_notes = payload.resolution_notes
    if payload.internal_notes is not None:
        c.internal_notes = payload.internal_notes
    c.assigned_to_user_id = actor.id
    log_audit(db, actor, "COMPLAINT_UPDATED", "COMPLAINT", c.id, {"status": payload.status})
    db.commit()
    return {"success": True}


# ---------------- SUPER ADMIN ----------------
@router.post("/admin/provision-owner", status_code=status.HTTP_201_CREATED)
def provision_store_owner(payload: ProvisionOwnerRequest, db: Session = Depends(get_db)):
    from app.core.config import settings
    from app.core.security import create_access_token, create_refresh_token
    if payload.provision_key.strip() != settings.OWNER_PROVISION_KEY:
        raise AppError(status.HTTP_403_FORBIDDEN, "INVALID_PROVISION_KEY", "Invalid Store Owner Setup Key")
    existing = db.query(User).filter(User.email == payload.email.lower().strip()).first()
    if existing:
        raise AppError(status.HTTP_409_CONFLICT, "USER_EXISTS", "An account with this email already exists")
    owner_role = db.query(Role).filter(Role.name == "OWNER").first()
    if not owner_role:
        raise AppError(status.HTTP_500_INTERNAL_SERVER_ERROR, "ROLE_MISSING", "OWNER role not initialized")

    new_owner = User(
        email=payload.email.lower().strip(),
        mobile=payload.mobile.strip() if payload.mobile and payload.mobile.strip() else None,
        full_name=payload.full_name.strip(),
        password_hash=get_password_hash(payload.password),
        is_active=True,
        is_verified=True,
    )
    db.add(new_owner)
    db.flush()
    db.add(UserRole(user_id=new_owner.id, role_id=owner_role.id))
    db.add(StaffProfile(
        user_id=new_owner.id,
        employee_code=f"EMP-OWN-{new_owner.id:03d}",
        department="Executive",
        designation="Store Owner",
    ))
    log_audit(db, new_owner, "OWNER_PROVISIONED", "USER", new_owner.id, {"email": new_owner.email})
    db.commit()
    return {
        "success": True,
        "access_token": create_access_token(str(new_owner.id), {"roles": ["OWNER"]}),
        "refresh_token": create_refresh_token(str(new_owner.id)),
        "user": {
            "id": new_owner.id,
            "email": new_owner.email,
            "mobile": new_owner.mobile,
            "full_name": new_owner.full_name,
            "roles": ["OWNER"],
            "permissions": [],
        },
    }


@router.get("/admin/users", dependencies=[Depends(require_roles("SUPER_ADMIN", "OWNER"))])
def admin_list_users(db: Session = Depends(get_db)):
    users = db.query(User).options(joinedload(User.user_roles).joinedload(UserRole.role)).filter(User.is_deleted == False).all()
    roles = db.query(Role).all()
    return {
        "success": True,
        "users": [
            {
                "id": u.id,
                "email": u.email,
                "full_name": u.full_name,
                "mobile": u.mobile,
                "is_active": u.is_active,
                "roles": [ur.role.name for ur in u.user_roles],
                "is_demo_data": u.is_demo_data,
            }
            for u in users
        ],
        "available_roles": [{"id": r.id, "name": r.name, "description": r.description} for r in roles],
    }


@router.post("/admin/users", status_code=status.HTTP_201_CREATED)
def admin_create_staff_user(
    payload: CreateStaffUserRequest,
    actor: User = Depends(require_roles("SUPER_ADMIN", "OWNER")),
    db: Session = Depends(get_db),
):
    existing = db.query(User).filter(User.email == payload.email.lower()).first()
    if existing:
        raise AppError(status.HTTP_409_CONFLICT, "USER_EXISTS", "Email already registered")
    role = db.query(Role).filter(Role.name == payload.role_name).first()
    if not role:
        raise AppError(status.HTTP_404_NOT_FOUND, "ROLE_NOT_FOUND", "Role not found")

    new_user = User(
        email=payload.email.lower(),
        mobile=payload.mobile,
        full_name=payload.full_name.strip(),
        password_hash=get_password_hash(payload.password),
        is_active=True,
        is_verified=True,
    )
    db.add(new_user)
    db.flush()
    db.add(UserRole(user_id=new_user.id, role_id=role.id))
    if payload.role_name == "CUSTOMER":
        from app.models import Customer
        db.add(Customer(user_id=new_user.id))
    else:
        db.add(StaffProfile(
            user_id=new_user.id,
            employee_code=f"EMP-{new_user.id:04d}",
            department=payload.department,
            designation=payload.role_name.replace("_", " ").title(),
        ))
    if payload.role_name == "DELIVERY_PARTNER":
        db.add(DeliveryPartner(user_id=new_user.id))
    log_audit(db, actor, "STAFF_USER_CREATED", "USER", new_user.id, {"role": role.name, "email": new_user.email})
    db.commit()
    return {"success": True, "user_id": new_user.id}


@router.post("/admin/users/{user_id}/role")
def admin_assign_role(
    user_id: int,
    payload: RoleAssignRequest,
    actor: User = Depends(require_roles("SUPER_ADMIN", "OWNER")),
    db: Session = Depends(get_db),
):
    actor_roles = getattr(actor, "_cached_roles", [])
    if payload.role_name == "SUPER_ADMIN" and "SUPER_ADMIN" not in actor_roles:
        raise AppError(status.HTTP_403_FORBIDDEN, "FORBIDDEN", "Only Super Admin can grant SUPER_ADMIN")
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise AppError(status.HTTP_404_NOT_FOUND, "USER_NOT_FOUND", "User not found")
    role = db.query(Role).filter(Role.name == payload.role_name).first()
    if not role:
        raise AppError(status.HTTP_404_NOT_FOUND, "ROLE_NOT_FOUND", "Role not found")
    existing = db.query(UserRole).filter(UserRole.user_id == target.id, UserRole.role_id == role.id).first()
    if not existing:
        db.add(UserRole(user_id=target.id, role_id=role.id))
        log_audit(db, actor, "ROLE_ASSIGNED", "USER", target.id, {"role": role.name})
        db.commit()
    return {"success": True}


@router.delete("/admin/users/{user_id}/role/{role_name}")
def admin_revoke_role(
    user_id: int,
    role_name: str,
    actor: User = Depends(require_roles("SUPER_ADMIN", "OWNER")),
    db: Session = Depends(get_db),
):
    actor_roles = getattr(actor, "_cached_roles", [])
    if role_name == "SUPER_ADMIN" and "SUPER_ADMIN" not in actor_roles:
        raise AppError(status.HTTP_403_FORBIDDEN, "FORBIDDEN", "Only Super Admin can revoke SUPER_ADMIN")
    role = db.query(Role).filter(Role.name == role_name).first()
    if not role:
        raise AppError(status.HTTP_404_NOT_FOUND, "ROLE_NOT_FOUND", "Role not found")
    ur = db.query(UserRole).filter(UserRole.user_id == user_id, UserRole.role_id == role.id).first()
    if ur:
        db.delete(ur)
        log_audit(db, actor, "ROLE_REVOKED", "USER", user_id, {"role": role_name})
        db.commit()
    return {"success": True}


@router.patch("/admin/users/{user_id}/status")
def admin_toggle_user_status(
    user_id: int,
    payload: UserStatusRequest,
    actor: User = Depends(require_roles("SUPER_ADMIN", "OWNER")),
    db: Session = Depends(get_db),
):
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise AppError(status.HTTP_404_NOT_FOUND, "USER_NOT_FOUND", "User not found")
    if target.id == actor.id and not payload.is_active:
        raise AppError(status.HTTP_400_BAD_REQUEST, "SELF_DISABLE", "Cannot disable your own account")
    target.is_active = payload.is_active
    log_audit(db, actor, "USER_STATUS_CHANGED", "USER", target.id, {"is_active": payload.is_active})
    db.commit()
    return {"success": True, "is_active": target.is_active}


# ---------------- NOTIFICATIONS ----------------
@router.get("/notifications")
def list_my_notifications(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    items = db.query(Notification).filter(Notification.user_id == user.id).order_by(Notification.created_at.desc()).limit(30).all()
    return {
        "success": True,
        "items": [
            {
                "id": n.id,
                "title": n.title,
                "message": n.message,
                "category": n.category,
                "is_read": n.is_read,
                "link": n.link,
                "created_at": n.created_at.isoformat(),
            }
            for n in items
        ],
    }


@router.post("/notifications/{notif_id}/read")
def mark_notification_read(notif_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    n = db.query(Notification).filter(Notification.id == notif_id, Notification.user_id == user.id).first()
    if n:
        n.is_read = True
        db.commit()
    return {"success": True}

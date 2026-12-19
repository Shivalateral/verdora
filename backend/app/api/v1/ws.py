import asyncio
from datetime import datetime, timezone
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, status
from sqlalchemy.orm import joinedload
from app.core.database import SessionLocal
from app.core.realtime import STAFF_ROLES, order_ws_manager
from app.core.security import decode_token
from app.models import DeliveryPartner, Role, User, UserRole

router = APIRouter(tags=["Realtime"])


def _authenticate_ws_token(token: str | None) -> dict | None:
    if not token:
        return None
    payload = decode_token(token)
    if not payload or payload.get("type") != "access":
        return None
    try:
        user_id = int(payload.get("sub", ""))
    except (TypeError, ValueError):
        return None

    db = SessionLocal()
    try:
        user = db.query(User).filter(User.id == user_id, User.is_active == True).first()
        if not user:
            return None
        role_rows = (
            db.query(Role.name)
            .join(UserRole, UserRole.role_id == Role.id)
            .filter(UserRole.user_id == user.id)
            .all()
        )
        roles = {r[0] for r in role_rows}
        partner = db.query(DeliveryPartner).filter(DeliveryPartner.user_id == user.id).first()
        return {
            "user_id": user.id,
            "roles": sorted(roles),
            "is_staff": bool(roles & STAFF_ROLES),
            "is_customer": "CUSTOMER" in roles,
            "partner_id": partner.id if partner else None,
        }
    finally:
        db.close()


@router.websocket("/ws/orders")
async def orders_websocket(websocket: WebSocket):
    token = websocket.query_params.get("token")
    identity = _authenticate_ws_token(token)
    if not identity:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="Unauthorized")
        return

    await order_ws_manager.connect(
        websocket,
        is_staff=identity["is_staff"],
        customer_user_id=identity["user_id"] if identity["is_customer"] else None,
        partner_id=identity["partner_id"],
    )
    try:
        await websocket.send_json({
            "event": "connected",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "scope": {
                "staff": identity["is_staff"],
                "customer": identity["is_customer"],
                "delivery_partner": identity["partner_id"] is not None,
            },
        })
        while True:
            raw = await websocket.receive_text()
            if raw.strip().lower() == "ping":
                await websocket.send_json({
                    "event": "pong",
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                })
    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        order_ws_manager.disconnect(websocket)

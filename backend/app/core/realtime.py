import asyncio
import json
from datetime import datetime, timezone
from typing import Any
from fastapi import WebSocket


STAFF_ROLES = {"OWNER", "SUPER_ADMIN", "OPERATIONS_MANAGER", "DELIVERY_MANAGER", "SUPPORT_STAFF"}


class OrderConnectionManager:
    """In-memory, role-scoped WebSocket hub for real-time order synchronization.

    Channels are strictly isolated:
    - staff_sockets: authorized Owner / Admin / Manager / Support connections
    - customer_sockets[user_id]: strictly that buyer's connections only
    - partner_sockets[partner_id]: strictly that delivery partner's connections only
    """

    def __init__(self) -> None:
        self.staff_sockets: set[WebSocket] = set()
        self.customer_sockets: dict[int, set[WebSocket]] = {}
        self.partner_sockets: dict[int, set[WebSocket]] = {}
        self._loop: asyncio.AbstractEventLoop | None = None

    def set_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    async def connect(
        self,
        websocket: WebSocket,
        *,
        is_staff: bool,
        customer_user_id: int | None = None,
        partner_id: int | None = None,
    ) -> None:
        await websocket.accept()
        try:
            self._loop = asyncio.get_running_loop()
        except RuntimeError:
            pass
        if is_staff:
            self.staff_sockets.add(websocket)
        if customer_user_id is not None:
            self.customer_sockets.setdefault(customer_user_id, set()).add(websocket)
        if partner_id is not None:
            self.partner_sockets.setdefault(partner_id, set()).add(websocket)

    def disconnect(self, websocket: WebSocket) -> None:
        self.staff_sockets.discard(websocket)
        for uid in list(self.customer_sockets.keys()):
            self.customer_sockets[uid].discard(websocket)
            if not self.customer_sockets[uid]:
                del self.customer_sockets[uid]
        for pid in list(self.partner_sockets.keys()):
            self.partner_sockets[pid].discard(websocket)
            if not self.partner_sockets[pid]:
                del self.partner_sockets[pid]

    async def _send_safe(self, sockets: set[WebSocket], message: str) -> None:
        dead: list[WebSocket] = []
        for ws in list(sockets):
            try:
                await ws.send_text(message)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(ws)

    async def broadcast_event(
        self,
        event: str,
        payload: dict[str, Any],
        *,
        notify_staff: bool = True,
        customer_user_id: int | None = None,
        partner_id: int | None = None,
    ) -> None:
        envelope = {
            "event": event,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            **payload,
        }
        message = json.dumps(envelope, default=str)

        targets: set[WebSocket] = set()
        if notify_staff:
            targets.update(self.staff_sockets)
        if customer_user_id is not None and customer_user_id in self.customer_sockets:
            targets.update(self.customer_sockets[customer_user_id])
        if partner_id is not None and partner_id in self.partner_sockets:
            targets.update(self.partner_sockets[partner_id])

        if targets:
            await self._send_safe(targets, message)

    def publish_sync(
        self,
        event: str,
        payload: dict[str, Any],
        *,
        notify_staff: bool = True,
        customer_user_id: int | None = None,
        partner_id: int | None = None,
    ) -> None:
        """Safe bridge to emit WebSocket events from synchronous FastAPI routes."""
        loop = self._loop
        if loop is None or loop.is_closed():
            return
        coro = self.broadcast_event(
            event,
            payload,
            notify_staff=notify_staff,
            customer_user_id=customer_user_id,
            partner_id=partner_id,
        )
        try:
            running = asyncio.get_running_loop()
            if running is loop:
                running.create_task(coro)
                return
        except RuntimeError:
            pass
        try:
            asyncio.run_coroutine_threadsafe(coro, loop)
        except RuntimeError:
            pass


order_ws_manager = OrderConnectionManager()

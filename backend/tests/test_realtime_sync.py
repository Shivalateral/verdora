from fastapi.testclient import TestClient
from app.main import app


def _login(client: TestClient, email: str, password: str = "Verdora@123") -> dict:
    resp = client.post("/api/v1/auth/login", json={"identifier": email, "password": password})
    assert resp.status_code == 200, f"Login failed for {email}: {resp.text}"
    return resp.json()


def test_websocket_rejects_missing_or_invalid_token():
    client = TestClient(app)
    try:
        with client.websocket_connect("/api/v1/ws/orders"):
            assert False, "Expected unauthorized WebSocket rejection"
    except Exception:
        pass

    try:
        with client.websocket_connect("/api/v1/ws/orders?token=invalid.jwt.token"):
            assert False, "Expected invalid token WebSocket rejection"
    except Exception:
        pass


def test_multi_buyer_realtime_sync_idempotency_and_isolation():
    with TestClient(app) as client:
        owner = _login(client, "owner@verdora.in")
        buyer1 = _login(client, "customer@verdora.in")
        buyer2 = _login(client, "priya@verdora.in")

        owner_token = owner["access_token"]
        buyer1_token = buyer1["access_token"]
        buyer2_token = buyer2["access_token"]

        owner_headers = {"Authorization": f"Bearer {owner_token}"}
        b1_headers = {"Authorization": f"Bearer {buyer1_token}"}

        # Verify ping/pong and role-scoped handshake for all three sockets
        with client.websocket_connect(f"/api/v1/ws/orders?token={owner_token}") as ws_owner, \
             client.websocket_connect(f"/api/v1/ws/orders?token={buyer1_token}") as ws_b1, \
             client.websocket_connect(f"/api/v1/ws/orders?token={buyer2_token}") as ws_b2:

            owner_hello = ws_owner.receive_json()
            assert owner_hello["event"] == "connected"
            assert owner_hello["scope"]["staff"] is True

            b1_hello = ws_b1.receive_json()
            assert b1_hello["event"] == "connected"
            assert b1_hello["scope"]["staff"] is False
            assert b1_hello["scope"]["customer"] is True

            b2_hello = ws_b2.receive_json()
            assert b2_hello["event"] == "connected"
            assert b2_hello["scope"]["staff"] is False

            ws_owner.send_text("ping")
            assert ws_owner.receive_json()["event"] == "pong"

            # Buyer 1 adds item to cart and fetches/uses a Hyderabad address
            prods = client.get("/api/v1/products?page_size=5").json()["items"]
            prod_id = next(p["id"] for p in prods if p["in_stock"])
            client.post("/api/v1/cart/items", json={"product_id": prod_id, "quantity": 1}, headers=b1_headers)

            addrs = client.get("/api/v1/addresses", headers=b1_headers).json()["items"]
            if not addrs:
                addr_resp = client.post(
                    "/api/v1/addresses",
                    json={
                        "label": "Home",
                        "recipient_name": "Sync Test Buyer",
                        "recipient_phone": "+919845099999",
                        "line1": "Plot 10, Jubilee Hills",
                        "city": "Hyderabad",
                        "state": "Telangana",
                        "postal_code": "500033",
                        "is_default": True,
                    },
                    headers=b1_headers,
                )
                addr_id = addr_resp.json()["address"]["id"]
            else:
                addr_id = addrs[0]["id"]

            # Place order with Idempotency-Key
            idemp = "ws-sync-test-key-001"
            r1 = client.post(
                "/api/v1/orders/checkout",
                json={"address_id": addr_id, "payment_method": "COD"},
                headers={**b1_headers, "Idempotency-Key": idemp},
            )
            assert r1.status_code == 201, r1.text
            order_id = r1.json()["order"]["id"]
            order_number = r1.json()["order"]["order_number"]

            # Owner MUST immediately receive order_created via WebSocket
            owner_evt = ws_owner.receive_json()
            assert owner_evt["event"] == "order_created"
            assert owner_evt["order_id"] == order_id
            assert owner_evt["order_number"] == order_number

            # Buyer 1 MUST receive their own order_created event
            b1_evt = ws_b1.receive_json()
            assert b1_evt["event"] == "order_created"
            assert b1_evt["order_id"] == order_id

            # Idempotent retry MUST return exact same order (no duplicate created)
            r2 = client.post(
                "/api/v1/orders/checkout",
                json={"address_id": addr_id, "payment_method": "COD"},
                headers={**b1_headers, "Idempotency-Key": idemp},
            )
            assert r2.status_code == 201
            assert r2.json()["order"]["id"] == order_id
            assert r2.json().get("duplicate_prevented") is True

            # Owner REST orders list persists the order and includes verified customer info
            owner_orders = client.get("/api/v1/owner/orders", headers=owner_headers).json()["items"]
            matched = [o for o in owner_orders if o["id"] == order_id]
            assert len(matched) == 1
            assert "customer" in matched[0]
            assert matched[0]["customer"]["email"] == "customer@verdora.in"

            # Buyer 2 MUST NOT be able to access Buyer 1's order via REST
            b2_headers = {"Authorization": f"Bearer {buyer2_token}"}
            forbidden = client.get(f"/api/v1/orders/{order_id}", headers=b2_headers)
            assert forbidden.status_code == 404

            # Buyer 2 MUST NOT have received Buyer 1's WebSocket event — send ping and confirm next frame is pong
            ws_b2.send_text("ping")
            b2_next = ws_b2.receive_json()
            assert b2_next["event"] == "pong", f"Cross-customer WS leak detected: {b2_next}"

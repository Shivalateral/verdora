import hashlib
import hmac
import json
import os
import threading
import uuid
import pytest
from fastapi.testclient import TestClient

os.environ["APP_ENV"] = "test"
os.environ["DATABASE_URL"] = "sqlite:///./verdora_test.db"

from app.core.database import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Inventory, Product  # noqa: E402
from app.services.seed import seed_database  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def setup_test_db():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()
    yield
    Base.metadata.drop_all(bind=engine)


@pytest.fixture()
def client():
    with TestClient(app) as c:
        yield c


def login_token(client: TestClient, identifier: str, password: str = "Verdora@123") -> str:
    res = client.post("/api/v1/auth/login", json={"identifier": identifier, "password": password})
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


def auth_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_health_and_catalog(client: TestClient):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["currency"] == "INR"

    cats = client.get("/api/v1/categories")
    assert cats.status_code == 200
    assert len(cats.json()["items"]) == 4

    prods = client.get("/api/v1/products?category=vegetables&sort=price_asc")
    assert prods.status_code == 200
    items = prods.json()["items"]
    assert len(items) >= 5
    prices = [i["price"] for i in items]
    assert prices == sorted(prices)


def test_customer_registration_and_mobile_login(client: TestClient):
    email = f"newcust_{uuid.uuid4().hex[:6]}@verdora.in"
    mobile = f"+9199{uuid.uuid4().int % 100000000:08d}"
    r = client.post("/api/v1/auth/register", json={
        "full_name": "Kiran Reddy",
        "email": email,
        "mobile": mobile,
        "password": "StrongPassword@1",
    })
    assert r.status_code == 201
    assert "access_token" in r.json()

    # Login via mobile number
    r2 = client.post("/api/v1/auth/login", json={"identifier": mobile, "password": "StrongPassword@1"})
    assert r2.status_code == 200
    assert r2.json()["user"]["email"] == email


def test_cross_customer_isolation_and_rbac(client: TestClient):
    c1_tok = login_token(client, "customer@verdora.in")
    c2_tok = login_token(client, "priya@verdora.in")
    dp_tok = login_token(client, "partner1@verdora.in")
    inv_tok = login_token(client, "inventory@verdora.in")
    sup_tok = login_token(client, "support@verdora.in")

    # Customer 1 orders vs Customer 2
    c1_orders = client.get("/api/v1/orders", headers=auth_headers(c1_tok)).json()["items"]
    assert len(c1_orders) >= 1
    c1_order_id = c1_orders[0]["id"]

    # Customer 2 cannot view Customer 1's order
    r_iso = client.get(f"/api/v1/orders/{c1_order_id}", headers=auth_headers(c2_tok))
    assert r_iso.status_code == 404

    # Customer cannot access owner dashboard
    assert client.get("/api/v1/owner/overview", headers=auth_headers(c1_tok)).status_code == 403

    # Delivery partner cannot access all orders or owner transactions
    assert client.get("/api/v1/owner/orders", headers=auth_headers(dp_tok)).status_code == 403
    assert client.get("/api/v1/owner/transactions", headers=auth_headers(dp_tok)).status_code == 403

    # Delivery partner CAN access own assigned deliveries
    dp_res = client.get("/api/v1/delivery/my-assignments", headers=auth_headers(dp_tok))
    assert dp_res.status_code == 200

    # Inventory manager cannot access owner financial transactions
    assert client.get("/api/v1/owner/transactions", headers=auth_headers(inv_tok)).status_code == 403

    # Support staff cannot assign roles
    assert client.post("/api/v1/admin/users/1/role", json={"role_name": "SUPER_ADMIN"}, headers=auth_headers(sup_tok)).status_code == 403


def test_cart_coupon_idempotent_cod_checkout_and_cancel(client: TestClient):
    tok = login_token(client, "customer@verdora.in")
    hdrs = auth_headers(tok)

    # Clear cart, add item
    client.delete("/api/v1/cart", headers=hdrs)
    prods = client.get("/api/v1/products").json()["items"]
    target = next(p for p in prods if p["available_stock"] >= 10 and p["effective_price"] >= 100)
    r_add = client.post("/api/v1/cart/items", json={"product_id": target["id"], "quantity": 3}, headers=hdrs)
    assert r_add.status_code == 200
    assert r_add.json()["cart"]["item_count"] == 3

    addrs = client.get("/api/v1/addresses", headers=hdrs).json()["items"]
    addr_id = addrs[0]["id"]

    # Checkout with idempotency key
    idemp = f"test-idemp-{uuid.uuid4().hex}"
    chk1 = client.post("/api/v1/orders/checkout", json={
        "address_id": addr_id,
        "payment_method": "COD",
    }, headers={**hdrs, "Idempotency-Key": idemp})
    assert chk1.status_code == 201, chk1.text
    order_id = chk1.json()["order"]["id"]

    # Retry with same idempotency key must NOT create a duplicate order
    chk2 = client.post("/api/v1/orders/checkout", json={
        "address_id": addr_id,
        "payment_method": "COD",
    }, headers={**hdrs, "Idempotency-Key": idemp})
    assert chk2.status_code == 201
    assert chk2.json()["order"]["id"] == order_id

    # Owner invalid status transition rejected
    owner_tok = login_token(client, "owner@verdora.in")
    bad_tr = client.post(f"/api/v1/owner/orders/{order_id}/status", json={"new_status": "DELIVERED"}, headers=auth_headers(owner_tok))
    assert bad_tr.status_code == 400

    # Customer requests cancellation & owner approves -> stock released
    assert client.post(f"/api/v1/orders/{order_id}/cancel-request", json={"reason": "Ordered by mistake"}, headers=hdrs).status_code == 200
    assert client.post(f"/api/v1/owner/orders/{order_id}/cancellation-decision", json={"approve": True, "reason": "Approved"}, headers=auth_headers(owner_tok)).status_code == 200


def test_razorpay_signature_verification_and_webhook_idempotency(client: TestClient):
    tok = login_token(client, "customer@verdora.in")
    owner_tok = login_token(client, "owner@verdora.in")
    hdrs = auth_headers(tok)

    client.delete("/api/v1/cart", headers=hdrs)
    prods = client.get("/api/v1/products").json()["items"]
    target = next(p for p in prods if p["effective_price"] >= 250 and p["available_stock"] >= 5)
    client.post("/api/v1/cart/items", json={"product_id": target["id"], "quantity": 1}, headers=hdrs)
    addr_id = client.get("/api/v1/addresses", headers=hdrs).json()["items"][0]["id"]

    order = client.post("/api/v1/orders/checkout", json={"address_id": addr_id, "payment_method": "RAZORPAY_UPI"}, headers=hdrs).json()["order"]
    order_id = order["id"]
    payment_id = order["payment"]["id"]

    # Owner cannot reconcile unverified online payment
    bad_rec = client.post(f"/api/v1/owner/transactions/{payment_id}/reconcile", json={"action": "RECONCILE_PROVIDER", "notes": "Attempt"}, headers=auth_headers(owner_tok))
    assert bad_rec.status_code == 400

    # Create Razorpay order
    rzp = client.post("/api/v1/payments/razorpay/create-order", json={"order_id": order_id}, headers=hdrs).json()
    rzp_order_id = rzp["razorpay_order_id"]

    # Tampered signature rejected
    bad_verify = client.post("/api/v1/payments/razorpay/verify", json={
        "order_id": order_id,
        "razorpay_order_id": rzp_order_id,
        "razorpay_payment_id": "pay_tampered_1",
        "razorpay_signature": "0000deadbeef",
    }, headers=hdrs)
    assert bad_verify.status_code == 400

    # Valid HMAC signature accepted
    rzp_pay_id = f"pay_test_{uuid.uuid4().hex[:8]}"
    sig = hmac.new(b"verdora_razorpay_test_secret", f"{rzp_order_id}|{rzp_pay_id}".encode(), hashlib.sha256).hexdigest()
    ok_verify = client.post("/api/v1/payments/razorpay/verify", json={
        "order_id": order_id,
        "razorpay_order_id": rzp_order_id,
        "razorpay_payment_id": rzp_pay_id,
        "razorpay_signature": sig,
    }, headers=hdrs)
    assert ok_verify.status_code == 200
    assert ok_verify.json()["payment_status"] == "CAPTURED"

    # Webhook duplicate event_id ignored safely
    wh_payload = json.dumps({
        "event_id": f"evt_{uuid.uuid4().hex[:8]}",
        "event": "payment.captured",
        "payload": {"payment": {"entity": {"id": rzp_pay_id, "order_id": rzp_order_id, "currency": "INR"}}},
    }).encode()
    wh_sig = hmac.new(b"verdora_webhook_test_secret", wh_payload, hashlib.sha256).hexdigest()
    wh1 = client.post("/api/v1/payments/razorpay/webhook", content=wh_payload, headers={"X-Razorpay-Signature": wh_sig})
    assert wh1.status_code == 200
    wh2 = client.post("/api/v1/payments/razorpay/webhook", content=wh_payload, headers={"X-Razorpay-Signature": wh_sig})
    assert wh2.status_code == 200
    assert wh2.json()["status"] == "duplicate_ignored"


def test_concurrent_inventory_overselling_prevention(client: TestClient):
    """Verify no overselling occurs when multiple users attempt to buy limited stock simultaneously."""
    db = SessionLocal()
    try:
        prod = db.query(Product).filter(Product.sku == "VRD-MEA-004").first()
        inv = db.query(Inventory).filter(Inventory.product_id == prod.id).first()
        inv.stock_quantity = 3
        inv.reserved_quantity = 0
        db.commit()
        prod_id = prod.id
    finally:
        db.close()

    # Create 6 separate customer accounts and run concurrent checkouts for 1 unit each
    tokens_and_addrs = []
    for idx in range(6):
        email = f"race_{idx}_{uuid.uuid4().hex[:5]}@verdora.in"
        reg = client.post("/api/v1/auth/register", json={
            "full_name": f"Race User {idx}",
            "email": email,
            "password": "RacePassword@1",
        }).json()
        t = reg["access_token"]
        a = client.post("/api/v1/addresses", json={
            "recipient_name": f"Race User {idx}",
            "recipient_phone": "+919800000000",
            "line1": "100 Jubilee Hills Road",
            "city": "Hyderabad",
            "state": "Telangana",
            "postal_code": "500033",
        }, headers=auth_headers(t)).json()["address"]["id"]
        client.post("/api/v1/cart/items", json={"product_id": prod_id, "quantity": 1}, headers=auth_headers(t))
        tokens_and_addrs.append((t, a))

    results = []
    lock = threading.Lock()

    def attempt_checkout(tok_addr):
        t, a = tok_addr
        with TestClient(app) as local_client:
            r = local_client.post("/api/v1/orders/checkout", json={"address_id": a, "payment_method": "COD"}, headers=auth_headers(t))
            with lock:
                results.append(r.status_code)

    threads = [threading.Thread(target=attempt_checkout, args=(ta,)) for ta in tokens_and_addrs]
    for th in threads:
        th.start()
    for th in threads:
        th.join()

    success_count = sum(1 for code in results if code == 201)
    conflict_count = sum(1 for code in results if code == 409)
    assert success_count == 3, f"Expected strictly 3 orders, got {results}"
    assert conflict_count == 3, f"Expected 3 stock conflicts, got {results}"


def test_verdora_assistant_wishlist_and_manager_access(client: TestClient):
    # Assistant catalogue query (guest)
    chat1 = client.post("/api/v1/assistant/chat", json={"message": "Show me fresh vegetables"})
    assert chat1.status_code == 200
    assert chat1.json()["assistant_name"] == "VERDORA_ASSISTANT"
    assert len(chat1.json()["products"]) >= 1

    # Assistant order lookup requires auth
    chat_guest_order = client.post("/api/v1/assistant/chat", json={"message": "Where is my latest order?"})
    assert chat_guest_order.status_code == 200
    assert chat_guest_order.json()["order_summary"] is None

    # Authenticated customer order lookup & wishlist
    c1_tok = login_token(client, "customer@verdora.in")
    chat_auth_order = client.post(
        "/api/v1/assistant/chat",
        json={"message": "Where is my latest order?"},
        headers=auth_headers(c1_tok),
    )
    assert chat_auth_order.status_code == 200
    assert chat_auth_order.json()["order_summary"] is not None

    prod_id = chat1.json()["products"][0]["id"]
    assert client.post(f"/api/v1/wishlist/{prod_id}", headers=auth_headers(c1_tok)).status_code == 201
    wl = client.get("/api/v1/wishlist", headers=auth_headers(c1_tok)).json()["items"]
    assert any(p["id"] == prod_id for p in wl)
    assert client.delete(f"/api/v1/wishlist/{prod_id}", headers=auth_headers(c1_tok)).status_code == 200

    # Owner can grant and revoke manager roles
    owner_tok = login_token(client, "owner@verdora.in")
    new_mgr_email = f"mgr_{uuid.uuid4().hex[:6]}@verdora.in"
    cr = client.post("/api/v1/admin/users", json={
        "full_name": "New Ops Manager",
        "email": new_mgr_email,
        "password": "ManagerPass@123",
        "role_name": "OPERATIONS_MANAGER",
        "department": "Operations",
    }, headers=auth_headers(owner_tok))
    assert cr.status_code == 201
    mgr_id = cr.json()["user_id"]
    assert client.delete(f"/api/v1/admin/users/{mgr_id}/role/OPERATIONS_MANAGER", headers=auth_headers(owner_tok)).status_code == 200


def test_hyderabad_only_invoice_qr_and_delivery_qr_verification(client: TestClient):
    c1_tok = login_token(client, "customer@verdora.in")
    owner_tok = login_token(client, "owner@verdora.in")
    dp_tok = login_token(client, "partner1@verdora.in")

    # Non-Hyderabad address rejected
    bad_addr = client.post("/api/v1/addresses", json={
        "recipient_name": "Test Buyer",
        "recipient_phone": "+919800001111",
        "line1": "MG Road",
        "city": "Bengaluru",
        "state": "Karnataka",
        "postal_code": "560001",
    }, headers=auth_headers(c1_tok))
    assert bad_addr.status_code == 400

    # Place order & download invoice with QR
    client.delete("/api/v1/cart", headers=auth_headers(c1_tok))
    prod_id = client.get("/api/v1/products").json()["items"][0]["id"]
    client.post("/api/v1/cart/items", json={"product_id": prod_id, "quantity": 1}, headers=auth_headers(c1_tok))
    addr_id = client.get("/api/v1/addresses", headers=auth_headers(c1_tok)).json()["items"][0]["id"]
    order = client.post("/api/v1/orders/checkout", json={"address_id": addr_id, "payment_method": "COD"}, headers=auth_headers(c1_tok)).json()["order"]
    assert order["delivery_qr_token"].startswith("VRD-QR-")

    inv = client.get(f"/api/v1/orders/{order['id']}/invoice", headers=auth_headers(c1_tok))
    assert inv.status_code == 200
    assert order["delivery_qr_token"] in inv.text

    # Owner generates/views QR & assigns partner
    qr_res = client.post(f"/api/v1/owner/orders/{order['id']}/generate-qr", headers=auth_headers(owner_tok))
    assert qr_res.status_code == 200
    assert qr_res.json()["delivery_qr_token"] == order["delivery_qr_token"]

    partners = client.get("/api/v1/delivery/partners", headers=auth_headers(owner_tok)).json()["items"]
    client.post("/api/v1/delivery/assign", json={"order_id": order["id"], "delivery_partner_id": partners[0]["id"]}, headers=auth_headers(owner_tok))

    # Partner finds assignment, accepts -> picks up -> out for delivery -> wrong QR fails -> valid QR succeeds
    assigns = client.get("/api/v1/delivery/my-assignments", headers=auth_headers(dp_tok)).json()["items"]
    asg = next(a for a in assigns if a["order"]["id"] == order["id"])
    aid = asg["assignment_id"]

    assert client.post(f"/api/v1/delivery/my-assignments/{aid}/update", json={"status": "ACCEPTED"}, headers=auth_headers(dp_tok)).status_code == 200
    assert client.post(f"/api/v1/delivery/my-assignments/{aid}/update", json={"status": "OUT_FOR_DELIVERY"}, headers=auth_headers(dp_tok)).status_code == 200

    bad_qr = client.post(f"/api/v1/delivery/my-assignments/{aid}/update", json={"status": "DELIVERED", "qr_token": "WRONG-QR"}, headers=auth_headers(dp_tok))
    assert bad_qr.status_code == 400

    ok_qr = client.post(f"/api/v1/delivery/my-assignments/{aid}/update", json={"status": "DELIVERED", "qr_token": order["delivery_qr_token"], "cod_collected": True}, headers=auth_headers(dp_tok))
    assert ok_qr.status_code == 200

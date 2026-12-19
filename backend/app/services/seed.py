import json
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from sqlalchemy.orm import Session
from app.core.security import get_password_hash
from app.models import (
    User, Role, Permission, UserRole, RolePermission,
    Customer, CustomerAddress, StaffProfile,
    ProductCategory, Product, ProductImage, Inventory, InventoryMovement,
    Coupon, Order, OrderItem, OrderStatusHistory,
    Payment, PaymentEvent, FinancialLedger,
    DeliveryPartner, DeliveryAssignment, ProductReview, CustomerComplaint,
    Notification, BusinessSetting, AuditLog,
)

ROLE_DEFINITIONS = {
    "CUSTOMER": [
        "catalog:read", "cart:manage", "order:create", "order:read_own", "order:cancel_own",
        "address:manage_own", "review:create", "complaint:create", "profile:manage_own",
    ],
    "SUPER_ADMIN": [
        "platform:admin", "users:manage", "roles:manage", "permissions:manage",
        "settings:manage", "catalog:manage", "orders:read_all", "orders:manage",
        "inventory:manage", "delivery:manage", "finance:read", "finance:verify",
        "audit:read", "system:monitor", "support:manage", "analytics:read",
    ],
    "OWNER": [
        "settings:manage", "catalog:manage", "orders:read_all", "orders:manage",
        "inventory:manage", "delivery:manage", "finance:read", "finance:verify",
        "refund:manage", "customers:read", "staff:manage", "analytics:read",
        "audit:read", "coupons:manage", "support:manage",
    ],
    "OPERATIONS_MANAGER": [
        "orders:read_all", "orders:manage", "support:manage", "analytics:read", "customers:read",
    ],
    "INVENTORY_MANAGER": [
        "catalog:read", "inventory:manage", "inventory:read", "analytics:read",
    ],
    "DELIVERY_MANAGER": [
        "orders:read_all", "delivery:manage", "delivery:assign", "analytics:read",
    ],
    "DELIVERY_PARTNER": [
        "delivery:read_assigned", "delivery:update_assigned",
    ],
    "SUPPORT_STAFF": [
        "customers:read", "orders:read_all", "support:manage",
    ],
}


def seed_database(db: Session) -> None:
    if db.query(Role).count() > 0:
        return

    now = datetime.now(timezone.utc)

    # 1. Roles & Permissions
    perm_map: dict[str, Permission] = {}
    all_perm_codes = sorted({p for perms in ROLE_DEFINITIONS.values() for p in perms})
    for code in all_perm_codes:
        perm = Permission(code=code, description=f"Permission to {code.replace(':', ' ')}")
        db.add(perm)
        perm_map[code] = perm
    db.flush()

    role_map: dict[str, Role] = {}
    for role_name, perms in ROLE_DEFINITIONS.items():
        role = Role(name=role_name, description=f"{role_name.replace('_', ' ').title()} role")
        db.add(role)
        db.flush()
        role_map[role_name] = role
        for p_code in perms:
            db.add(RolePermission(role_id=role.id, permission_id=perm_map[p_code].id))

    # 2. Business Settings
    db.add(BusinessSetting(
        business_name="REALONE GROCERY",
        tagline="Farm-Fresh Groceries & Artisanal Staples",
        support_email="care@verdora.in",
        support_phone="+91 40 4123 9800",
        address="Road No. 36, Jubilee Hills, Hyderabad, Telangana 500033",
        currency="INR",
        timezone="Asia/Kolkata",
        delivery_charge=Decimal("40.00"),
        min_order_value=Decimal("0.00"),
        free_delivery_threshold=Decimal("699.00"),
        tax_rate_percent=Decimal("5.00"),
        default_low_stock_threshold=12,
        cancellation_policy="Orders may be cancelled before they are marked Out for Delivery.",
        refund_policy="Approved refunds are initiated within 24 hours and credited in 3-5 business days.",
        business_hours="06:00 AM - 11:00 PM IST",
        notifications_enabled=True,
    ))

    # 3. Demo Users (One per role + extra customer & partner)
    demo_pw = get_password_hash("Verdora@123")

    def create_user(email: str, mobile: str, name: str, role_name: str, emp_code: str | None = None, dept: str | None = None, desig: str | None = None) -> User:
        u = User(
            email=email,
            mobile=mobile,
            full_name=name,
            password_hash=demo_pw,
            is_active=True,
            is_verified=True,
            is_demo_data=True,
        )
        db.add(u)
        db.flush()
        db.add(UserRole(user_id=u.id, role_id=role_map[role_name].id))
        if emp_code:
            db.add(StaffProfile(
                user_id=u.id,
                employee_code=emp_code,
                department=dept or "Operations",
                designation=desig or role_name.replace("_", " ").title(),
                is_demo_data=True,
            ))
        return u

    cust_user = create_user("customer@verdora.in", "+919845011101", "Aarav Sharma", "CUSTOMER")
    cust_user2 = create_user("priya@verdora.in", "+919845011102", "Priya Nair", "CUSTOMER")
    owner_user = create_user("owner@verdora.in", "+919845022201", "Vikramaditya Rao", "OWNER", "EMP-OWN-001", "Executive", "Store Owner")
    admin_user = create_user("admin@verdora.in", "+919845022202", "Meera Krishnan", "SUPER_ADMIN", "EMP-ADM-001", "Platform", "Super Administrator")
    ops_user = create_user("ops@verdora.in", "+919845022203", "Rohan Deshmukh", "OPERATIONS_MANAGER", "EMP-OPS-001", "Operations", "Operations Manager")
    inv_user = create_user("inventory@verdora.in", "+919845022204", "Kavita Iyer", "INVENTORY_MANAGER", "EMP-INV-001", "Supply Chain", "Inventory Manager")
    del_mgr_user = create_user("deliverymgr@verdora.in", "+919845022205", "Siddharth Menon", "DELIVERY_MANAGER", "EMP-DEL-001", "Logistics", "Delivery Manager")
    partner_user1 = create_user("partner1@verdora.in", "+919845033301", "Karthik Gowda", "DELIVERY_PARTNER", "EMP-DP-001", "Fleet", "Delivery Partner")
    partner_user2 = create_user("partner2@verdora.in", "+919845033302", "Manjunath K", "DELIVERY_PARTNER", "EMP-DP-002", "Fleet", "Delivery Partner")
    support_user = create_user("support@verdora.in", "+919845022206", "Ananya Verma", "SUPPORT_STAFF", "EMP-SUP-001", "Customer Care", "Support Specialist")

    # Customers & Addresses
    c1 = Customer(user_id=cust_user.id, loyalty_points=420, is_demo_data=True)
    c2 = Customer(user_id=cust_user2.id, loyalty_points=180, is_demo_data=True)
    db.add_all([c1, c2])
    db.flush()

    addr1 = CustomerAddress(
        customer_id=c1.id, label="Home", recipient_name="Aarav Sharma", recipient_phone="+919845011101",
        line1="Flat 402, Palm Grove Residency, Road No. 12", line2="Banjara Hills",
        landmark="Near KBR Park", city="Hyderabad", state="Telangana", postal_code="500034",
        delivery_instructions="Leave with security if unavailable", is_default=True,
    )
    addr2 = CustomerAddress(
        customer_id=c1.id, label="Office", recipient_name="Aarav Sharma", recipient_phone="+919845011101",
        line1="Level 5, Cyber Pearl, HITEC City", line2="Madhapur",
        city="Hyderabad", state="Telangana", postal_code="500081", is_default=False,
    )
    addr3 = CustomerAddress(
        customer_id=c2.id, label="Home", recipient_name="Priya Nair", recipient_phone="+919845011102",
        line1="21, Jubilee Hills Checkpost", city="Hyderabad", state="Telangana", postal_code="500033", is_default=True,
    )
    db.add_all([addr1, addr2, addr3])

    # Delivery Partners
    dp1 = DeliveryPartner(user_id=partner_user1.id, vehicle_type="Electric Scooter", vehicle_number="TS-09-EV-4821", service_zone="Banjara Hills & Jubilee Hills, Hyderabad", verification_status="APPROVED", otp_verified=True, is_available=True, completed_deliveries=148, is_demo_data=True)
    dp2 = DeliveryPartner(user_id=partner_user2.id, vehicle_type="Insulated Cargo Van", vehicle_number="TS-07-GR-9012", service_zone="HITEC City & Gachibowli, Hyderabad", verification_status="APPROVED", otp_verified=True, is_available=True, completed_deliveries=92, is_demo_data=True)
    db.add_all([dp1, dp2])
    db.flush()

    # 4. Categories
    categories_data = [
        ("Vegetables", "vegetables", "Farm-picked organic & seasonal vegetables harvested at dawn.", "https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=900&q=80", 1),
        ("Fresh Meat", "fresh-meat", "Antibiotic-free, hygienically chilled farm chicken & tender mutton cuts.", "https://images.unsplash.com/photo-1607623814075-e51df1bdc82f?auto=format&fit=crop&w=900&q=80", 2),
        ("Milk & Dairy", "milk-and-dairy", "A2 grass-fed milk, artisan paneer, and probiotic-rich farm curd.", "https://images.unsplash.com/photo-1628088062854-d1870b4553da?auto=format&fit=crop&w=900&q=80", 3),
        ("Groceries", "groceries", "Cold-pressed oils, heirloom grains, single-origin spices, and pantry essentials.", "https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=900&q=80", 4),
    ]
    cat_map: dict[str, ProductCategory] = {}
    for name, slug, desc, img, order_idx in categories_data:
        cat = ProductCategory(name=name, slug=slug, description=desc, image_url=img, display_order=order_idx, is_demo_data=True)
        db.add(cat)
        db.flush()
        cat_map[slug] = cat

    # 5. Products (18 rich products across all 4 categories)
    products_data = [
        # Vegetables
        ("vegetables", "Organic Baby Spinach (Palak)", "organic-baby-spinach", "VRD-VEG-001", "Tender hydroponic spinach leaves, triple-washed.", 58, 45, "250g", "Hosur Hydroponics", True, True, False, True, 65, "https://images.unsplash.com/photo-1576045057995-568f588f82fb?auto=format&fit=crop&w=900&q=80"),
        ("vegetables", "Vine-Ripened Heirloom Tomatoes", "heirloom-tomatoes", "VRD-VEG-002", "Juicy, sweet red tomatoes grown without synthetic pesticides.", 64, 52, "500g", "Chikkaballapur Farms", True, False, True, True, 80, "https://images.unsplash.com/photo-1592924357228-91a4daadcfea?auto=format&fit=crop&w=900&q=80"),
        ("vegetables", "Nashik Red Onions", "nashik-red-onions", "VRD-VEG-003", "Crisp, pungent red onions sorted for daily cooking.", 48, 42, "1kg", "Nashik Collective", False, True, False, True, 120, "https://images.unsplash.com/photo-1618512496248-a07fe83aa8cb?auto=format&fit=crop&w=900&q=80"),
        ("vegetables", "Ooty Baby Potatoes", "ooty-baby-potatoes", "VRD-VEG-004", "Creamy, thin-skinned hill potatoes ideal for roasting.", 55, None, "1kg", "Nilgiri Hills", False, False, True, False, 90, "https://images.unsplash.com/photo-1518977676601-b53f82aba655?auto=format&fit=crop&w=900&q=80"),
        ("vegetables", "Sweet Ooty Carrots", "sweet-ooty-carrots", "VRD-VEG-005", "Crunchy, beta-carotene rich orange carrots.", 62, 49, "500g", "Ooty Valley", True, True, True, False, 55, "https://images.unsplash.com/photo-1598170845058-32b9d6a5da37?auto=format&fit=crop&w=900&q=80"),
        ("vegetables", "Fresh Coriander & Mint Bunch", "fresh-coriander-mint", "VRD-VEG-006", "Aromatic morning-harvested herb duo.", 30, 24, "200g", "Kolar Gardens", False, True, False, False, 8, "https://images.unsplash.com/photo-1592921870789-04563d55041c?auto=format&fit=crop&w=900&q=80"),
        # Fresh Meat
        ("fresh-meat", "Free-Range Chicken Curry Cut", "free-range-chicken-curry-cut", "VRD-MEA-001", "Skinless, tender bone-in cuts chilled at 0-4°C.", 320, 279, "500g", "Coorg Poultry", True, True, False, True, 35, "https://images.unsplash.com/photo-1604503468506-a8da13d82791?auto=format&fit=crop&w=900&q=80"),
        ("fresh-meat", "Chicken Breast Boneless Fillet", "chicken-breast-boneless", "VRD-MEA-002", "Lean high-protein fillets trimmed for grilling.", 340, 299, "500g", "Coorg Poultry", True, False, False, True, 28, "https://images.unsplash.com/photo-1587593810167-a84920ea0781?auto=format&fit=crop&w=900&q=80"),
        ("fresh-meat", "Pasture-Raised Mutton Curry Cut", "pasture-raised-mutton-curry", "VRD-MEA-003", "Rich, tender goat cuts from Bannur pastures.", 680, 629, "500g", "Mandya Pastures", True, True, True, False, 18, "https://images.unsplash.com/photo-1603048297172-c92544798d5a?auto=format&fit=crop&w=900&q=80"),
        ("fresh-meat", "Mutton Keema (Minced)", "mutton-keema-minced", "VRD-MEA-004", "Freshly ground lean mutton for kebabs and curries.", 720, None, "500g", "Mandya Pastures", False, False, False, False, 9, "https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=900&q=80"),
        # Milk & Dairy
        ("milk-and-dairy", "A2 Gir Cow Farm Milk", "a2-gir-cow-milk", "VRD-DAI-001", "Unadulterated glass-bottled A2 milk delivered chilled.", 95, 85, "1 Litre", "Kanakapura Dairy", True, True, False, True, 75, "https://images.unsplash.com/photo-1550583724-b2692b85b150?auto=format&fit=crop&w=900&q=80"),
        ("milk-and-dairy", "Artisanal Malai Paneer", "artisanal-malai-paneer", "VRD-DAI-002", "Soft, velvety cottage cheese crafted fresh every morning.", 140, 119, "200g", "Kanakapura Dairy", True, True, False, True, 42, "https://images.unsplash.com/photo-1631452180519-c014fe946bc7?auto=format&fit=crop&w=900&q=80"),
        ("milk-and-dairy", "Probiotic Clay-Pot Curd", "probiotic-clay-pot-curd", "VRD-DAI-003", "Thick, creamy dahi set naturally with live cultures.", 75, 65, "400g", "Kanakapura Dairy", False, True, False, True, 50, "https://images.unsplash.com/photo-1571212515416-fef01fc43637?auto=format&fit=crop&w=900&q=80"),
        ("milk-and-dairy", "Cultured Bilona Cow Ghee", "cultured-bilona-ghee", "VRD-DAI-004", "Slow-churned aromatic A2 ghee from curd.", 780, 699, "500ml", "Mysuru Creamery", True, False, True, False, 24, "https://images.unsplash.com/photo-1615485290382-441e4d049cb5?auto=format&fit=crop&w=900&q=80"),
        # Groceries
        ("groceries", "Aged Dehraduni Basmati Rice", "aged-dehraduni-basmati-rice", "VRD-GRO-001", "Extra-long aromatic grains aged for 24 months.", 240, 199, "1kg", "Uttarakhand Estates", True, True, False, True, 60, "https://images.unsplash.com/photo-1586201375761-83865001e31c?auto=format&fit=crop&w=900&q=80"),
        ("groceries", "Wood-Pressed Groundnut Oil", "wood-pressed-groundnut-oil", "VRD-GRO-002", "Cold-extracted unrefined oil retaining natural nutrients.", 390, 349, "1 Litre", "Tumkur Mill", True, False, True, True, 40, "https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?auto=format&fit=crop&w=900&q=80"),
        ("groceries", "Single-Origin Malabar Black Pepper", "malabar-black-pepper", "VRD-GRO-003", "Bold, sun-dried peppercorns from Wayanad.", 220, 189, "100g", "Wayanad Spice Co.", False, True, True, False, 32, "https://images.unsplash.com/photo-1596040033229-a9821ebd058d?auto=format&fit=crop&w=900&q=80"),
        ("groceries", "Raw Forest Wildflower Honey", "raw-forest-honey", "VRD-GRO-004", "Unheated, unfiltered golden honey from Western Ghats.", 450, 389, "350g", "BR Hills Apiary", True, True, True, False, 22, "https://images.unsplash.com/photo-1587049352846-4a222e784d38?auto=format&fit=crop&w=900&q=80"),
    ]

    prod_map: dict[str, Product] = {}
    for cat_slug, name, slug, sku, desc, price, disc, unit, origin, feat, trend, seas, best, stock, img_url in products_data:
        p = Product(
            category_id=cat_map[cat_slug].id,
            name=name,
            slug=slug,
            sku=sku,
            short_description=desc,
            description=f"{desc} Sourced directly from {origin} with full farm-to-doorstep cold-chain traceability.",
            price=Decimal(str(price)),
            discount_price=Decimal(str(disc)) if disc else None,
            unit=unit,
            origin=origin,
            is_featured=feat,
            is_trending=trend,
            is_seasonal=seas,
            is_bestseller=best,
            is_demo_data=True,
        )
        db.add(p)
        db.flush()
        db.add(ProductImage(product_id=p.id, image_url=img_url, alt_text=name, is_primary=True, sort_order=0))
        db.add(Inventory(product_id=p.id, stock_quantity=stock, reserved_quantity=0, low_stock_threshold=12))
        db.add(InventoryMovement(
            product_id=p.id, movement_type="RESTOCK", quantity_delta=stock,
            previous_quantity=0, new_quantity=stock, reason="Initial DEMO_DATA stock", created_by_user_id=inv_user.id,
        ))
        prod_map[sku] = p

    # 6. Coupons
    db.add_all([
        Coupon(code="VERDORA15", title="15% Off Fresh Basket", description="Get 15% off up to ₹150 on orders above ₹499", discount_type="PERCENTAGE", discount_value=Decimal("15.00"), max_discount_amount=Decimal("150.00"), min_order_amount=Decimal("499.00"), expires_at=now + timedelta(days=90), is_demo_data=True),
        Coupon(code="FIRST100", title="₹100 Off First Order", description="Flat ₹100 off on your very first Verdora order above ₹399", discount_type="FLAT", discount_value=Decimal("100.00"), min_order_amount=Decimal("399.00"), first_order_only=True, expires_at=now + timedelta(days=90), is_demo_data=True),
        Coupon(code="FREEDEL", title="Free Express Delivery", description="Zero delivery fee on orders above ₹299", discount_type="FREE_DELIVERY", discount_value=Decimal("40.00"), min_order_amount=Decimal("299.00"), expires_at=now + timedelta(days=90), is_demo_data=True),
    ])

    # 7. Sample Orders & Payments (DEMO_DATA)
    snap1 = json.dumps({
        "label": "Home", "recipient_name": "Aarav Sharma", "recipient_phone": "+919845011101",
        "line1": "Flat 402, Palm Grove Residency, Road No. 12", "line2": "Banjara Hills",
        "city": "Hyderabad", "state": "Telangana", "postal_code": "500034",
    })
    snap2 = json.dumps({
        "label": "Home", "recipient_name": "Priya Nair", "recipient_phone": "+919845011102",
        "line1": "21, Jubilee Hills Checkpost", "city": "Hyderabad", "state": "Telangana", "postal_code": "500033",
    })

    # Order 1: Delivered + Razorpay Captured & Verified
    o1 = Order(
        order_number="VRD-2026-1001", customer_id=c1.id, status="DELIVERED",
        payment_method="RAZORPAY_UPI", payment_status="CAPTURED",
        subtotal_amount=Decimal("648.00"), discount_amount=Decimal("0.00"),
        delivery_charge=Decimal("40.00"), tax_amount=Decimal("32.40"), total_amount=Decimal("720.40"),
        shipping_address_snapshot=snap1, delivery_qr_token="VRD-QR-DEMO1001", is_demo_data=True, created_at=now - timedelta(days=2),
    )
    db.add(o1)
    db.flush()
    db.add_all([
        OrderItem(order_id=o1.id, product_id=prod_map["VRD-VEG-001"].id, product_name="Organic Baby Spinach (Palak)", product_unit="250g", unit_price=Decimal("45.00"), quantity=2, line_total=Decimal("90.00")),
        OrderItem(order_id=o1.id, product_id=prod_map["VRD-MEA-001"].id, product_name="Free-Range Chicken Curry Cut", product_unit="500g", unit_price=Decimal("279.00"), quantity=2, line_total=Decimal("558.00")),
    ])
    for st in ["ORDER_PLACED", "ORDER_CONFIRMED", "ORDER_ACCEPTED", "PREPARING", "READY_FOR_DISPATCH", "ASSIGNED_TO_DELIVERY_PARTNER", "OUT_FOR_DELIVERY", "DELIVERED"]:
        db.add(OrderStatusHistory(order_id=o1.id, new_status=st, updated_by_user_id=owner_user.id, reason="DEMO_DATA workflow"))
    p1 = Payment(
        transaction_ref="TXN-DEMO-1001", order_id=o1.id, customer_id=c1.id,
        payment_method="RAZORPAY_UPI", provider="RAZORPAY",
        provider_order_id="order_demo_rzp_1001", provider_payment_id="pay_demo_rzp_1001",
        amount=Decimal("720.40"), status="CAPTURED", reconciliation_status="VERIFIED",
        verified_by_user_id=owner_user.id, verified_at=now - timedelta(days=2), is_demo_data=True,
    )
    db.add(p1)
    db.flush()
    db.add(PaymentEvent(payment_id=p1.id, provider_event_id="evt_demo_1001", event_type="payment.captured", payload_json='{"demo":true}', signature_verified=True))
    db.add(DeliveryAssignment(order_id=o1.id, delivery_partner_id=dp1.id, assigned_by_user_id=del_mgr_user.id, status="DELIVERED", delivered_at=now - timedelta(days=2), is_demo_data=True))
    db.add(FinancialLedger(order_id=o1.id, payment_id=p1.id, entry_type="PAYMENT_COLLECTED", amount=Decimal("720.40"), description="DEMO_DATA Razorpay UPI verified", created_by_user_id=owner_user.id, is_demo_data=True))

    # Order 2: Out for delivery + COD Pending Collection
    o2 = Order(
        order_number="VRD-2026-1002", customer_id=c1.id, status="OUT_FOR_DELIVERY",
        payment_method="COD", payment_status="PENDING",
        subtotal_amount=Decimal("527.00"), discount_amount=Decimal("0.00"),
        delivery_charge=Decimal("40.00"), tax_amount=Decimal("26.35"), total_amount=Decimal("593.35"),
        shipping_address_snapshot=snap1, delivery_qr_token="VRD-QR-DEMO1002", is_demo_data=True, created_at=now - timedelta(hours=3),
    )
    db.add(o2)
    db.flush()
    db.add_all([
        OrderItem(order_id=o2.id, product_id=prod_map["VRD-DAI-001"].id, product_name="A2 Gir Cow Farm Milk", product_unit="1 Litre", unit_price=Decimal("85.00"), quantity=2, line_total=Decimal("170.00")),
        OrderItem(order_id=o2.id, product_id=prod_map["VRD-DAI-002"].id, product_name="Artisanal Malai Paneer", product_unit="200g", unit_price=Decimal("119.00"), quantity=3, line_total=Decimal("357.00")),
    ])
    for st in ["ORDER_PLACED", "ORDER_CONFIRMED", "ORDER_ACCEPTED", "PREPARING", "READY_FOR_DISPATCH", "ASSIGNED_TO_DELIVERY_PARTNER", "OUT_FOR_DELIVERY"]:
        db.add(OrderStatusHistory(order_id=o2.id, new_status=st, updated_by_user_id=ops_user.id, reason="DEMO_DATA active delivery"))
    p2 = Payment(
        transaction_ref="TXN-DEMO-1002", order_id=o2.id, customer_id=c1.id,
        payment_method="COD", provider="COD", amount=Decimal("593.35"),
        status="PENDING", reconciliation_status="UNRECONCILED", is_demo_data=True,
    )
    db.add(p2)
    db.add(DeliveryAssignment(order_id=o2.id, delivery_partner_id=dp1.id, assigned_by_user_id=del_mgr_user.id, status="OUT_FOR_DELIVERY", is_demo_data=True))

    # Order 3: Customer 2 Placed Order
    o3 = Order(
        order_number="VRD-2026-1003", customer_id=c2.id, status="ORDER_PLACED",
        payment_method="COD", payment_status="PENDING",
        subtotal_amount=Decimal("548.00"), discount_amount=Decimal("0.00"),
        delivery_charge=Decimal("40.00"), tax_amount=Decimal("27.40"), total_amount=Decimal("615.40"),
        shipping_address_snapshot=snap2, delivery_qr_token="VRD-QR-DEMO1003", is_demo_data=True, created_at=now - timedelta(minutes=25),
    )
    db.add(o3)
    db.flush()
    db.add(OrderItem(order_id=o3.id, product_id=prod_map["VRD-GRO-001"].id, product_name="Aged Dehraduni Basmati Rice", product_unit="1kg", unit_price=Decimal("199.00"), quantity=1, line_total=Decimal("199.00")))
    db.add(OrderItem(order_id=o3.id, product_id=prod_map["VRD-GRO-002"].id, product_name="Wood-Pressed Groundnut Oil", product_unit="1 Litre", unit_price=Decimal("349.00"), quantity=1, line_total=Decimal("349.00")))
    db.add(OrderStatusHistory(order_id=o3.id, new_status="ORDER_PLACED", updated_by_user_id=cust_user2.id, reason="Order placed by customer"))
    db.add(Payment(transaction_ref="TXN-DEMO-1003", order_id=o3.id, customer_id=c2.id, payment_method="COD", provider="COD", amount=Decimal("615.40"), status="PENDING", is_demo_data=True))

    # Reviews & Complaints & Notifications & Audit
    db.add(ProductReview(product_id=prod_map["VRD-VEG-001"].id, customer_id=c1.id, order_id=o1.id, rating=5, title="Crisp & Zero Grit!", comment="Best baby spinach in Bengaluru. Delivered chilled at 7 AM.", is_verified_purchase=True, is_demo_data=True))
    db.add(ProductReview(product_id=prod_map["VRD-MEA-001"].id, customer_id=c1.id, order_id=o1.id, rating=5, title="Super fresh cut", comment="Vacuum-sealed, clean, and tender.", is_verified_purchase=True, is_demo_data=True))
    db.add(CustomerComplaint(ticket_number="TKT-DEMO-101", customer_id=c1.id, order_id=o1.id, subject="Requesting GST invoice copy", description="Could you share the itemized GST invoice for my office reimbursement?", status="OPEN", is_demo_data=True))
    db.add(Notification(user_id=cust_user.id, title="Order VRD-2026-1002 Out for Delivery", message="Karthik Gowda is on the way with your fresh dairy basket.", category="DELIVERY", link="/orders"))
    db.add(Notification(user_id=owner_user.id, title="Low Stock Alert: 2 Items", message="Fresh Coriander & Mint Bunch (8) and Mutton Keema (9) are below threshold.", category="INVENTORY", link="/owner/inventory"))
    db.add(AuditLog(actor_user_id=admin_user.id, actor_email=admin_user.email, action="SEED_DEMO_DATA", entity_type="SYSTEM", details_json='{"note":"Initial DEMO_DATA seeded"}'))

    db.commit()

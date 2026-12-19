from decimal import Decimal
from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, joinedload
from app.api.deps import get_current_customer
from app.core.database import get_db
from app.core.exceptions import AppError
from app.models import BusinessSetting, Cart, CartItem, Customer, Product

router = APIRouter(prefix="/cart", tags=["Cart"])


class CartItemAddRequest(BaseModel):
    product_id: int
    quantity: int = Field(default=1, ge=1, le=50)


class CartItemUpdateRequest(BaseModel):
    quantity: int = Field(ge=0, le=50)


def _get_or_create_cart(db: Session, customer_id: int) -> Cart:
    cart = (
        db.query(Cart)
        .options(joinedload(Cart.items).joinedload(CartItem.product).joinedload(Product.images), joinedload(Cart.items).joinedload(CartItem.product).joinedload(Product.inventory))
        .filter(Cart.customer_id == customer_id)
        .first()
    )
    if not cart:
        cart = Cart(customer_id=customer_id)
        db.add(cart)
        db.flush()
    return cart


def _build_cart_response(db: Session, cart: Cart) -> dict:
    settings_row = db.query(BusinessSetting).first()
    delivery_fee_cfg = settings_row.delivery_charge if settings_row else Decimal("40.00")
    free_threshold = settings_row.free_delivery_threshold if settings_row else Decimal("699.00")
    tax_rate = settings_row.tax_rate_percent if settings_row else Decimal("5.00")

    items_out = []
    subtotal = Decimal("0.00")
    total_mrp = Decimal("0.00")
    has_stock_issue = False

    for ci in cart.items:
        p = ci.product
        if not p or p.is_deleted or not p.is_active:
            continue
        unit_price = p.discount_price if (p.discount_price is not None and p.discount_price < p.price) else p.price
        line_total = (unit_price * ci.quantity).quantize(Decimal("0.01"))
        line_mrp = (p.price * ci.quantity).quantize(Decimal("0.01"))
        available = p.inventory.available_quantity if p.inventory else 0
        if ci.quantity > available:
            has_stock_issue = True
        subtotal += line_total
        total_mrp += line_mrp
        primary_img = next((img.image_url for img in p.images if img.is_primary), p.images[0].image_url if p.images else None)
        items_out.append({
            "id": ci.id,
            "product_id": p.id,
            "product_name": p.name,
            "slug": p.slug,
            "unit": p.unit,
            "unit_price": float(unit_price),
            "mrp": float(p.price),
            "quantity": ci.quantity,
            "line_total": float(line_total),
            "available_stock": available,
            "stock_ok": ci.quantity <= available,
            "image_url": primary_img,
        })

    product_savings = (total_mrp - subtotal).quantize(Decimal("0.01"))
    delivery_charge = Decimal("0.00") if (subtotal == 0 or subtotal >= free_threshold) else delivery_fee_cfg
    tax_amount = (subtotal * tax_rate / Decimal("100")).quantize(Decimal("0.01"))
    payable_total = (subtotal + delivery_charge + tax_amount).quantize(Decimal("0.01"))

    return {
        "success": True,
        "cart": {
            "id": cart.id,
            "items": items_out,
            "item_count": sum(i["quantity"] for i in items_out),
            "subtotal": float(subtotal),
            "product_savings": float(product_savings),
            "delivery_charge": float(delivery_charge),
            "free_delivery_threshold": float(free_threshold),
            "tax_amount": float(tax_amount),
            "total": float(payable_total),
            "currency": "INR",
            "has_stock_issue": has_stock_issue,
        },
    }


@router.get("")
def get_cart(customer: Customer = Depends(get_current_customer), db: Session = Depends(get_db)):
    cart = _get_or_create_cart(db, customer.id)
    db.commit()
    return _build_cart_response(db, cart)


@router.post("/items")
def add_cart_item(payload: CartItemAddRequest, customer: Customer = Depends(get_current_customer), db: Session = Depends(get_db)):
    product = db.query(Product).options(joinedload(Product.inventory)).filter(Product.id == payload.product_id, Product.is_deleted == False, Product.is_active == True).first()
    if not product:
        raise AppError(status.HTTP_404_NOT_FOUND, "PRODUCT_NOT_FOUND", "Product not found")
    available = product.inventory.available_quantity if product.inventory else 0

    cart = _get_or_create_cart(db, customer.id)
    existing = next((i for i in cart.items if i.product_id == payload.product_id), None)
    target_qty = (existing.quantity if existing else 0) + payload.quantity
    if target_qty > available:
        raise AppError(status.HTTP_409_CONFLICT, "INSUFFICIENT_STOCK", f"Only {available} units available for {product.name}")

    if existing:
        existing.quantity = target_qty
    else:
        db.add(CartItem(cart_id=cart.id, product_id=payload.product_id, quantity=payload.quantity))
    db.commit()
    cart = _get_or_create_cart(db, customer.id)
    return _build_cart_response(db, cart)


@router.patch("/items/{product_id}")
def update_cart_item(product_id: int, payload: CartItemUpdateRequest, customer: Customer = Depends(get_current_customer), db: Session = Depends(get_db)):
    cart = _get_or_create_cart(db, customer.id)
    item = next((i for i in cart.items if i.product_id == product_id), None)
    if not item:
        raise AppError(status.HTTP_404_NOT_FOUND, "CART_ITEM_NOT_FOUND", "Item not in cart")

    if payload.quantity == 0:
        db.delete(item)
    else:
        available = item.product.inventory.available_quantity if item.product and item.product.inventory else 0
        if payload.quantity > available:
            raise AppError(status.HTTP_409_CONFLICT, "INSUFFICIENT_STOCK", f"Only {available} units available")
        item.quantity = payload.quantity

    db.commit()
    cart = _get_or_create_cart(db, customer.id)
    return _build_cart_response(db, cart)


@router.delete("/items/{product_id}")
def remove_cart_item(product_id: int, customer: Customer = Depends(get_current_customer), db: Session = Depends(get_db)):
    cart = _get_or_create_cart(db, customer.id)
    item = next((i for i in cart.items if i.product_id == product_id), None)
    if item:
        db.delete(item)
        db.commit()
    cart = _get_or_create_cart(db, customer.id)
    return _build_cart_response(db, cart)


@router.delete("")
def clear_cart(customer: Customer = Depends(get_current_customer), db: Session = Depends(get_db)):
    cart = _get_or_create_cart(db, customer.id)
    for item in list(cart.items):
        db.delete(item)
    db.commit()
    cart = _get_or_create_cart(db, customer.id)
    return _build_cart_response(db, cart)

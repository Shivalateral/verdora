from decimal import Decimal
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import asc, desc, or_
from sqlalchemy.orm import Session, joinedload
from app.core.cache import cache
from app.core.database import get_db
from app.core.exceptions import AppError
from app.models import BusinessSetting, Inventory, Product, ProductCategory, ProductReview

router = APIRouter(tags=["Catalog"])


def _serialize_product(p: Product) -> dict:
    inv = p.inventory
    available = inv.available_quantity if inv else 0
    effective_price = p.discount_price if (p.discount_price is not None and p.discount_price < p.price) else p.price
    discount_pct = 0
    if p.discount_price is not None and p.price > 0 and p.discount_price < p.price:
        discount_pct = int(((p.price - p.discount_price) / p.price) * 100)
    primary_img = next((img.image_url for img in p.images if img.is_primary), p.images[0].image_url if p.images else None)
    return {
        "id": p.id,
        "category_id": p.category_id,
        "category_name": p.category.name if p.category else None,
        "category_slug": p.category.slug if p.category else None,
        "name": p.name,
        "slug": p.slug,
        "sku": p.sku,
        "short_description": p.short_description,
        "description": p.description,
        "price": float(p.price),
        "discount_price": float(p.discount_price) if p.discount_price is not None else None,
        "effective_price": float(effective_price),
        "discount_percent": discount_pct,
        "unit": p.unit,
        "origin": p.origin,
        "status": p.status,
        "is_active": p.is_active,
        "is_featured": p.is_featured,
        "is_trending": p.is_trending,
        "is_seasonal": p.is_seasonal,
        "is_bestseller": p.is_bestseller,
        "available_stock": available,
        "in_stock": available > 0,
        "low_stock": inv is not None and 0 < available <= inv.low_stock_threshold,
        "primary_image": primary_img,
        "images": [{"id": i.id, "image_url": i.image_url, "alt_text": i.alt_text, "is_primary": i.is_primary} for i in p.images],
        "is_demo_data": p.is_demo_data,
    }


@router.get("/categories")
def list_categories(db: Session = Depends(get_db)):
    cached = cache.get("catalog:categories")
    if cached:
        return cached
    cats = (
        db.query(ProductCategory)
        .filter(ProductCategory.is_deleted == False, ProductCategory.is_active == True)
        .order_by(ProductCategory.display_order.asc())
        .all()
    )
    data = {
        "success": True,
        "items": [
            {
                "id": c.id,
                "name": c.name,
                "slug": c.slug,
                "description": c.description,
                "image_url": c.image_url,
                "display_order": c.display_order,
            }
            for c in cats
        ],
    }
    cache.set("catalog:categories", data, ttl_seconds=60)
    return data


@router.get("/products")
def list_products(
    search: str | None = Query(default=None),
    category: str | None = Query(default=None, description="Category slug or ID"),
    min_price: Decimal | None = Query(default=None),
    max_price: Decimal | None = Query(default=None),
    featured: bool | None = Query(default=None),
    trending: bool | None = Query(default=None),
    seasonal: bool | None = Query(default=None),
    bestseller: bool | None = Query(default=None),
    in_stock_only: bool = Query(default=False),
    sort: str = Query(default="featured", pattern="^(featured|price_asc|price_desc|newest|name_asc)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=24, ge=1, le=100),
    db: Session = Depends(get_db),
):
    cache_key = f"catalog:products:{search}:{category}:{min_price}:{max_price}:{featured}:{trending}:{seasonal}:{bestseller}:{in_stock_only}:{sort}:{page}:{page_size}"
    cached = cache.get(cache_key)
    if cached:
        return cached

    q = (
        db.query(Product)
        .options(joinedload(Product.category), joinedload(Product.images), joinedload(Product.inventory))
        .filter(Product.is_deleted == False, Product.is_active == True)
    )

    if search:
        term = f"%{search.strip()}%"
        q = q.filter(or_(Product.name.ilike(term), Product.short_description.ilike(term), Product.origin.ilike(term)))

    if category:
        if category.isdigit():
            q = q.filter(Product.category_id == int(category))
        else:
            q = q.join(ProductCategory).filter(ProductCategory.slug == category)

    if featured is not None:
        q = q.filter(Product.is_featured == featured)
    if trending is not None:
        q = q.filter(Product.is_trending == trending)
    if seasonal is not None:
        q = q.filter(Product.is_seasonal == seasonal)
    if bestseller is not None:
        q = q.filter(Product.is_bestseller == bestseller)

    if min_price is not None:
        q = q.filter(Product.price >= min_price)
    if max_price is not None:
        q = q.filter(Product.price <= max_price)

    if in_stock_only:
        q = q.join(Inventory).filter((Inventory.stock_quantity - Inventory.reserved_quantity) > 0)

    if sort == "price_asc":
        q = q.order_by(asc(Product.price))
    elif sort == "price_desc":
        q = q.order_by(desc(Product.price))
    elif sort == "newest":
        q = q.order_by(desc(Product.created_at))
    elif sort == "name_asc":
        q = q.order_by(asc(Product.name))
    else:
        q = q.order_by(desc(Product.is_featured), desc(Product.is_bestseller), asc(Product.id))

    total = q.count()
    items = q.offset((page - 1) * page_size).limit(page_size).all()

    resp = {
        "success": True,
        "items": [_serialize_product(p) for p in items],
        "pagination": {
            "page": page,
            "page_size": page_size,
            "total": total,
            "total_pages": max(1, (total + page_size - 1) // page_size),
        },
    }
    cache.set(cache_key, resp, ttl_seconds=30)
    return resp


@router.get("/products/{slug_or_id}")
def get_product_detail(slug_or_id: str, db: Session = Depends(get_db)):
    q = (
        db.query(Product)
        .options(joinedload(Product.category), joinedload(Product.images), joinedload(Product.inventory))
        .filter(Product.is_deleted == False, Product.is_active == True)
    )
    if slug_or_id.isdigit():
        product = q.filter(Product.id == int(slug_or_id)).first()
    else:
        product = q.filter(Product.slug == slug_or_id).first()
    if not product:
        raise AppError(status.HTTP_404_NOT_FOUND, "PRODUCT_NOT_FOUND", "Product not found")

    reviews = (
        db.query(ProductReview)
        .filter(ProductReview.product_id == product.id)
        .order_by(ProductReview.created_at.desc())
        .limit(20)
        .all()
    )
    related = (
        db.query(Product)
        .options(joinedload(Product.category), joinedload(Product.images), joinedload(Product.inventory))
        .filter(Product.category_id == product.category_id, Product.id != product.id, Product.is_deleted == False, Product.is_active == True)
        .limit(4)
        .all()
    )
    avg_rating = round(sum(r.rating for r in reviews) / len(reviews), 1) if reviews else 5.0
    return {
        "success": True,
        "product": _serialize_product(product),
        "rating_summary": {"average": avg_rating, "count": len(reviews)},
        "reviews": [
            {
                "id": r.id,
                "rating": r.rating,
                "title": r.title,
                "comment": r.comment,
                "is_verified_purchase": r.is_verified_purchase,
                "created_at": r.created_at.isoformat(),
            }
            for r in reviews
        ],
        "related_products": [_serialize_product(rp) for rp in related],
    }


@router.get("/storefront/settings")
def get_public_storefront_settings(db: Session = Depends(get_db)):
    s = db.query(BusinessSetting).first()
    if not s:
        return {"success": True, "settings": {"business_name": "VERDORA", "currency": "INR", "timezone": "Asia/Kolkata"}}
    return {
        "success": True,
        "settings": {
            "business_name": s.business_name,
            "tagline": s.tagline,
            "logo_url": s.logo_url,
            "support_email": s.support_email,
            "support_phone": s.support_phone,
            "address": s.address,
            "currency": s.currency,
            "timezone": s.timezone,
            "delivery_charge": float(s.delivery_charge),
            "min_order_value": float(s.min_order_value),
            "free_delivery_threshold": float(s.free_delivery_threshold),
            "tax_rate_percent": float(s.tax_rate_percent),
            "business_hours": s.business_hours,
            "cancellation_policy": s.cancellation_policy,
            "refund_policy": s.refund_policy,
        },
    }

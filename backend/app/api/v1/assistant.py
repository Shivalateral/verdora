from datetime import datetime, timezone
import httpx
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload
from app.api.deps import get_optional_current_user
from app.api.v1.catalog import _serialize_product
from app.core.config import settings
from app.core.database import get_db
from app.models import (
    BusinessSetting,
    Coupon,
    Customer,
    Order,
    Product,
    ProductCategory,
    User,
)

router = APIRouter(prefix="/assistant", tags=["AI Shopping Assistant"])


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=600)


def _enhance_with_ai_if_configured(user_query: str, fallback_reply: str, context_facts: str) -> str:
    """Optionally polish natural-language reply using backend-only AI_API_KEY, strictly grounded in DB facts."""
    if not settings.AI_API_KEY or settings.APP_ENV == "test":
        return fallback_reply
    try:
        prompt = (
            "You are VERDORA_ASSISTANT, a friendly, trustworthy grocery shopping assistant for VERDORA (currency INR ₹). "
            "Use ONLY the verified facts below. Never invent prices, stock, discounts, or order statuses.\n\n"
            f"VERIFIED_FACTS:\n{context_facts}\n\n"
            f"CUSTOMER_MESSAGE: {user_query}\n"
            "Reply concisely in 1-3 natural sentences."
        )
        url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key={settings.AI_API_KEY}"
        with httpx.Client(timeout=4.0) as client:
            resp = client.post(url, json={"contents": [{"parts": [{"text": prompt}]}]})
            if resp.status_code == 200:
                data = resp.json()
                text = data.get("candidates", [{}])[0].get("content", {}).get("parts", [{}])[0].get("text")
                if text and text.strip():
                    return text.strip()
    except Exception:
        pass
    return fallback_reply


@router.post("/chat")
def verdora_assistant_chat(
    payload: ChatRequest,
    user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    text = payload.message.strip()
    lower = text.lower()
    now = datetime.now(timezone.utc)

    products_out = []
    order_summary = None
    suggested_questions = [
        "Show me fresh vegetables",
        "Do you have A2 milk or paneer?",
        "What offers are active right now?",
        "Where is my latest order?",
    ]
    escalate_to_support = False

    # 1. Order Status Lookup (strictly authenticated customer's own latest order)
    if any(k in lower for k in ["where is my order", "my order", "order status", "track order", "latest order"]):
        if not user:
            reply = (
                "I'd be happy to check your order status! Please sign in with your buyer account first "
                "so I can securely look up your orders."
            )
            suggested_questions = ["Show me fresh vegetables", "What are your delivery charges?"]
        else:
            customer = db.query(Customer).filter(Customer.user_id == user.id).first()
            if not customer:
                reply = "Your account does not have a customer order profile. Please use the Buyer Storefront to place orders."
            else:
                latest = (
                    db.query(Order)
                    .filter(Order.customer_id == customer.id)
                    .order_by(Order.created_at.desc())
                    .first()
                )
                if not latest:
                    reply = "You haven't placed any orders yet. Would you like me to recommend some fresh produce?"
                else:
                    status_human = latest.status.replace("_", " ").lower()
                    reply = (
                        f"Your latest order {latest.order_number} (₹{latest.total_amount:.2f}) is currently "
                        f"'{status_human}'. Payment status: {latest.payment_status}."
                    )
                    order_summary = {
                        "id": latest.id,
                        "order_number": latest.order_number,
                        "status": latest.status,
                        "payment_status": latest.payment_status,
                        "total_amount": float(latest.total_amount),
                    }
        return {
            "success": True,
            "assistant_name": "VERDORA_ASSISTANT",
            "reply": reply,
            "products": [],
            "order_summary": order_summary,
            "suggested_questions": suggested_questions,
            "escalate_to_support": escalate_to_support,
            "timestamp": now.isoformat(),
        }

    # 2. Offers & Coupons (real DB coupons)
    if any(k in lower for k in ["offer", "coupon", "discount", "promo", "code"]):
        coupons = db.query(Coupon).filter(Coupon.is_active == True).all()
        active_list = []
        for c in coupons:
            if c.expires_at:
                exp = c.expires_at if c.expires_at.tzinfo else c.expires_at.replace(tzinfo=timezone.utc)
                if now > exp:
                    continue
            active_list.append(f"{c.code} ({c.title}, min ₹{c.min_order_amount})")
        if active_list:
            reply = "Here are the active Verdora offers you can apply at checkout: " + "; ".join(active_list) + "."
        else:
            reply = "There are no active coupon codes at the moment, though many products carry direct seasonal discounts."
        return {
            "success": True,
            "assistant_name": "VERDORA_ASSISTANT",
            "reply": reply,
            "products": [],
            "suggested_questions": ["Show me fresh vegetables", "What are your delivery charges?"],
            "escalate_to_support": False,
            "timestamp": now.isoformat(),
        }

    # 3. Policies (Delivery, Cancellation, Refund from BusinessSetting)
    if any(k in lower for k in ["delivery", "shipping", "cancel", "refund", "policy", "charge", "fee"]):
        s = db.query(BusinessSetting).first()
        if s:
            reply = (
                f"Delivery is ₹{s.delivery_charge:.2f} (FREE on orders ₹{s.free_delivery_threshold:.2f}+, "
                f"minimum order ₹{s.min_order_value:.2f}). Cancellation policy: {s.cancellation_policy} "
                f"Refund policy: {s.refund_policy}"
            )
        else:
            reply = "Delivery charges and policies are displayed transparently at checkout."
        return {
            "success": True,
            "assistant_name": "VERDORA_ASSISTANT",
            "reply": reply,
            "products": [],
            "suggested_questions": ["What offers are active right now?", "I need help with an issue"],
            "escalate_to_support": False,
            "timestamp": now.isoformat(),
        }

    # 4. Human Support Escalation
    if any(k in lower for k in ["help", "support", "complaint", "issue", "damaged", "missing", "human", "agent"]):
        reply = (
            "I'm sorry you're experiencing an issue. You can submit a support ticket directly from your Account "
            "Support section or contact care@verdora.in (+91 80 4123 9800), and our team will assist you promptly."
        )
        return {
            "success": True,
            "assistant_name": "VERDORA_ASSISTANT",
            "reply": reply,
            "products": [],
            "suggested_questions": ["Where is my latest order?", "What is your refund policy?"],
            "escalate_to_support": True,
            "timestamp": now.isoformat(),
        }

    # 5. Catalogue & Category Product Search (strictly real DB products)
    q = (
        db.query(Product)
        .options(joinedload(Product.category), joinedload(Product.images), joinedload(Product.inventory))
        .filter(Product.is_deleted == False, Product.is_active == True)
    )

    matched_cat = None
    if any(k in lower for k in ["vegetable", "veggie", "spinach", "palak", "tomato", "onion", "potato", "carrot"]):
        matched_cat = "vegetables"
    elif any(k in lower for k in ["meat", "chicken", "mutton", "keema"]):
        matched_cat = "fresh-meat"
    elif any(k in lower for k in ["milk", "dairy", "curd", "paneer", "ghee", "dahi"]):
        matched_cat = "milk-and-dairy"
    elif any(k in lower for k in ["grocery", "groceries", "rice", "oil", "pepper", "honey", "spice"]):
        matched_cat = "groceries"

    # Extract meaningful keywords
    stop_words = {"show", "me", "fresh", "do", "you", "have", "any", "find", "recommend", "need", "want", "please", "the", "a", "an", "for", "of", "in", "or"}
    tokens = [w.strip("?,!.") for w in lower.split() if len(w.strip("?,!.")) >= 3 and w.strip("?,!.") not in stop_words]

    specific_matches = []
    if tokens:
        filters = [or_(Product.name.ilike(f"%{t}%"), Product.short_description.ilike(f"%{t}%")) for t in tokens]
        specific_matches = q.filter(or_(*filters)).limit(4).all()

    if not specific_matches and matched_cat:
        specific_matches = q.join(ProductCategory).filter(ProductCategory.slug == matched_cat).limit(4).all()

    if not specific_matches:
        # Fallback to featured in-stock items so shopper gets helpful real suggestions
        specific_matches = q.filter(Product.is_featured == True).limit(4).all()
        reply = (
            "I couldn't find an exact match for that query, so here are some of our popular fresh items "
            "currently available in the Verdora catalogue:"
        )
    else:
        products_out = [_serialize_product(p) for p in specific_matches]
        in_stock_count = sum(1 for p in products_out if p["in_stock"])
        fallback = (
            f"Of course! Here are {len(products_out)} matching items from our live catalogue "
            f"({in_stock_count} currently in stock). You can compare prices and units or add them directly to your basket."
        )
        facts = "\n".join(
            f"- {p['name']} ({p['unit']}): ₹{p['effective_price']} | in_stock={p['in_stock']} (qty={p['available_stock']})"
            for p in products_out
        )
        reply = _enhance_with_ai_if_configured(text, fallback, facts)
        return {
            "success": True,
            "assistant_name": "VERDORA_ASSISTANT",
            "reply": reply,
            "products": products_out,
            "suggested_questions": ["What offers are active right now?", "What are your delivery charges?"],
            "escalate_to_support": False,
            "timestamp": now.isoformat(),
        }

    products_out = [_serialize_product(p) for p in specific_matches]
    return {
        "success": True,
        "assistant_name": "VERDORA_ASSISTANT",
        "reply": reply,
        "products": products_out,
        "suggested_questions": ["Show me fresh vegetables", "Do you have milk?", "What offers are active?"],
        "escalate_to_support": False,
        "timestamp": now.isoformat(),
    }

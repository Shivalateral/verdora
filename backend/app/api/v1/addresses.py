from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from app.api.deps import get_current_customer
from app.core.database import get_db
from app.core.exceptions import AppError
from app.models import Customer, CustomerAddress

router = APIRouter(prefix="/addresses", tags=["Addresses"])


class AddressCreateRequest(BaseModel):
    label: str = Field(default="Home", max_length=50)
    recipient_name: str = Field(min_length=2, max_length=150)
    recipient_phone: str = Field(min_length=8, max_length=20)
    line1: str = Field(min_length=4, max_length=255)
    line2: str | None = Field(default=None, max_length=255)
    landmark: str | None = Field(default=None, max_length=150)
    city: str = Field(min_length=2, max_length=100)
    state: str = Field(min_length=2, max_length=100)
    postal_code: str = Field(min_length=4, max_length=20)
    delivery_instructions: str | None = None
    is_default: bool = False


class AddressUpdateRequest(BaseModel):
    label: str | None = None
    recipient_name: str | None = None
    recipient_phone: str | None = None
    line1: str | None = None
    line2: str | None = None
    landmark: str | None = None
    city: str | None = None
    state: str | None = None
    postal_code: str | None = None
    delivery_instructions: str | None = None
    is_default: bool | None = None


def _serialize_addr(a: CustomerAddress) -> dict:
    return {
        "id": a.id,
        "label": a.label,
        "recipient_name": a.recipient_name,
        "recipient_phone": a.recipient_phone,
        "line1": a.line1,
        "line2": a.line2,
        "landmark": a.landmark,
        "city": a.city,
        "state": a.state,
        "postal_code": a.postal_code,
        "delivery_instructions": a.delivery_instructions,
        "is_default": a.is_default,
    }


def validate_hyderabad_address(city: str, postal_code: str) -> None:
    if city.strip().lower() != "hyderabad":
        raise AppError(
            status.HTTP_400_BAD_REQUEST,
            "SERVICE_AREA_RESTRICTED",
            "Verdora currently delivers only within Hyderabad. Please enter Hyderabad as your city.",
        )
    pin = postal_code.strip()
    if not (pin.isdigit() and len(pin) == 6 and pin.startswith("500")):
        raise AppError(
            status.HTTP_400_BAD_REQUEST,
            "PIN_NOT_SERVICEABLE",
            "We currently deliver only to Hyderabad PIN codes (6 digits starting with 500, e.g. 500033).",
        )


@router.get("")
def list_addresses(customer: Customer = Depends(get_current_customer), db: Session = Depends(get_db)):
    addrs = (
        db.query(CustomerAddress)
        .filter(CustomerAddress.customer_id == customer.id, CustomerAddress.is_deleted == False)
        .order_by(CustomerAddress.is_default.desc(), CustomerAddress.id.desc())
        .all()
    )
    return {"success": True, "items": [_serialize_addr(a) for a in addrs]}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_address(payload: AddressCreateRequest, customer: Customer = Depends(get_current_customer), db: Session = Depends(get_db)):
    validate_hyderabad_address(payload.city, payload.postal_code)
    existing_count = db.query(CustomerAddress).filter(CustomerAddress.customer_id == customer.id, CustomerAddress.is_deleted == False).count()
    make_default = payload.is_default or existing_count == 0
    if make_default:
        db.query(CustomerAddress).filter(CustomerAddress.customer_id == customer.id).update({"is_default": False})

    addr = CustomerAddress(
        customer_id=customer.id,
        label=payload.label,
        recipient_name=payload.recipient_name,
        recipient_phone=payload.recipient_phone,
        line1=payload.line1,
        line2=payload.line2,
        landmark=payload.landmark,
        city=payload.city,
        state=payload.state,
        postal_code=payload.postal_code,
        delivery_instructions=payload.delivery_instructions,
        is_default=make_default,
    )
    db.add(addr)
    db.commit()
    db.refresh(addr)
    return {"success": True, "address": _serialize_addr(addr)}


@router.patch("/{address_id}")
def update_address(address_id: int, payload: AddressUpdateRequest, customer: Customer = Depends(get_current_customer), db: Session = Depends(get_db)):
    addr = db.query(CustomerAddress).filter(
        CustomerAddress.id == address_id,
        CustomerAddress.customer_id == customer.id,
        CustomerAddress.is_deleted == False,
    ).first()
    if not addr:
        raise AppError(status.HTTP_404_NOT_FOUND, "ADDRESS_NOT_FOUND", "Address not found")

    if payload.city is not None or payload.postal_code is not None:
        validate_hyderabad_address(payload.city or addr.city, payload.postal_code or addr.postal_code)

    if payload.is_default:
        db.query(CustomerAddress).filter(CustomerAddress.customer_id == customer.id).update({"is_default": False})

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(addr, field, value)

    db.commit()
    db.refresh(addr)
    return {"success": True, "address": _serialize_addr(addr)}


@router.delete("/{address_id}")
def delete_address(address_id: int, customer: Customer = Depends(get_current_customer), db: Session = Depends(get_db)):
    addr = db.query(CustomerAddress).filter(
        CustomerAddress.id == address_id,
        CustomerAddress.customer_id == customer.id,
        CustomerAddress.is_deleted == False,
    ).first()
    if not addr:
        raise AppError(status.HTTP_404_NOT_FOUND, "ADDRESS_NOT_FOUND", "Address not found")
    addr.is_deleted = True
    addr.is_default = False
    db.commit()
    return {"success": True, "message": "Address deleted"}

import asyncio
import os
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from app.api.v1 import addresses, assistant, auth, cart, catalog, coupons, delivery_onboarding, orders, owner, payments, staff, ws
from app.core.config import settings
from app.core.database import Base, SessionLocal, engine
from app.core.exceptions import AppError, app_error_handler, unhandled_error_handler, validation_error_handler
from app.core.realtime import order_ws_manager
import app.models  # noqa: F401
from app.services.seed import seed_database


@asynccontextmanager
async def lifespan(app: FastAPI):
    order_ws_manager.set_loop(asyncio.get_running_loop())
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version="1.0.0",
    docs_url="/api/docs",
    redoc_url="/api/redoc",
    openapi_url="/api/openapi.json",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def security_headers_middleware(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


app.add_exception_handler(AppError, app_error_handler)
app.add_exception_handler(RequestValidationError, validation_error_handler)
app.add_exception_handler(Exception, unhandled_error_handler)


@app.get("/", tags=["Health"])
def root():
    return {
        "status": "online",
        "service": settings.APP_NAME,
        "health": "/health",
        "docs": "/api/docs",
        "api_prefix": settings.API_V1_PREFIX,
    }


@app.get("/health", tags=["Health"])
def health_check():
    return {
        "status": "healthy",
        "service": settings.APP_NAME,
        "environment": settings.APP_ENV,
        "currency": settings.DEFAULT_CURRENCY,
        "timezone": settings.DEFAULT_TIMEZONE,
    }


prefix = settings.API_V1_PREFIX
app.include_router(auth.router, prefix=prefix)
app.include_router(catalog.router, prefix=prefix)
app.include_router(cart.router, prefix=prefix)
app.include_router(addresses.router, prefix=prefix)
app.include_router(coupons.router, prefix=prefix)
app.include_router(orders.router, prefix=prefix)
app.include_router(payments.router, prefix=prefix)
app.include_router(owner.router, prefix=prefix)
app.include_router(staff.router, prefix=prefix)
app.include_router(assistant.router, prefix=prefix)
app.include_router(delivery_onboarding.router, prefix=prefix)
app.include_router(ws.router, prefix=prefix)

uploads_dir = os.path.join(os.path.dirname(os.path.dirname(__file__)), "uploads")
os.makedirs(uploads_dir, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=uploads_dir), name="uploads")

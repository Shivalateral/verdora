import threading
from contextlib import contextmanager
from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, sessionmaker, Session
from app.core.config import settings

connect_args = {}
engine_kwargs = {
    "echo": False,
    "future": True,
}

if settings.is_sqlite:
    connect_args = {"check_same_thread": False, "timeout": 30}
else:
    engine_kwargs.update({
        "pool_size": 20,
        "max_overflow": 40,
        "pool_pre_ping": True,
        "pool_recycle": 1800,
    })

engine = create_engine(
    settings.database_url_normalized,
    connect_args=connect_args,
    **engine_kwargs,
)

if settings.is_sqlite:
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute("PRAGMA synchronous=NORMAL")
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, class_=Session)

# Thread-safe lock for critical inventory/order sections when running on SQLite
sqlite_tx_lock = threading.RLock()


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


@contextmanager
def critical_transaction(db: Session):
    """Ensure serialized critical section on SQLite while relying on DB row locks on PostgreSQL."""
    if settings.is_sqlite:
        with sqlite_tx_lock:
            yield db
    else:
        yield db

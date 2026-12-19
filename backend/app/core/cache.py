import json
import threading
import time
from typing import Any, Optional
import redis
from app.core.config import settings


class CacheService:
    """Redis-backed cache with automatic in-memory TTL fallback for local dev."""

    def __init__(self) -> None:
        self._memory: dict[str, tuple[float, str]] = {}
        self._lock = threading.Lock()
        self._redis: Optional[redis.Redis] = None
        if settings.REDIS_URL:
            try:
                client = redis.from_url(settings.REDIS_URL, decode_responses=True, socket_connect_timeout=1)
                client.ping()
                self._redis = client
            except Exception:
                self._redis = None

    def get(self, key: str) -> Optional[Any]:
        if self._redis:
            try:
                val = self._redis.get(key)
                return json.loads(val) if val else None
            except Exception:
                pass
        with self._lock:
            item = self._memory.get(key)
            if not item:
                return None
            expires_at, payload = item
            if time.time() > expires_at:
                del self._memory[key]
                return None
            return json.loads(payload)

    def set(self, key: str, value: Any, ttl_seconds: int = 60) -> None:
        payload = json.dumps(value, default=str)
        if self._redis:
            try:
                self._redis.setex(key, ttl_seconds, payload)
                return
            except Exception:
                pass
        with self._lock:
            self._memory[key] = (time.time() + ttl_seconds, payload)

    def delete_prefix(self, prefix: str) -> None:
        if self._redis:
            try:
                keys = list(self._redis.scan_iter(f"{prefix}*"))
                if keys:
                    self._redis.delete(*keys)
            except Exception:
                pass
        with self._lock:
            to_del = [k for k in self._memory if k.startswith(prefix)]
            for k in to_del:
                del self._memory[k]

    def increment_rate_limit(self, key: str, window_seconds: int) -> int:
        if self._redis:
            try:
                pipe = self._redis.pipeline()
                pipe.incr(key)
                pipe.expire(key, window_seconds)
                res = pipe.execute()
                return int(res[0])
            except Exception:
                pass
        now = time.time()
        with self._lock:
            item = self._memory.get(key)
            if not item or now > item[0]:
                self._memory[key] = (now + window_seconds, "1")
                return 1
            count = int(item[1]) + 1
            self._memory[key] = (item[0], str(count))
            return count


cache = CacheService()

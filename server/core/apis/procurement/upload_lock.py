"""
upload_lock.py — Shared Redis-backed upload lock for bulk upload endpoints.

Both open_purchase_order.py and inventory.py import from HERE.
Neither imports from the other, eliminating any circular import risk.

Lock key: "bulk_upload_lock"
TTL:      600 seconds (10 min) — auto-expires if the server crashes mid-upload.
"""
import json
import os
from datetime import datetime

import pytz

UPLOAD_LOCK_KEY = "bulk_upload_lock"
UPLOAD_LOCK_TTL = 600  # 10 minutes — safety-net TTL if server crashes mid-upload


def _acquire_upload_lock(upload_type: str) -> bool:
    """Try to acquire the global upload lock. Returns True if acquired.

    Uses Redis SET NX EX — atomic, works across all Gunicorn workers.
    Returns True (allow upload) if Redis is unavailable.
    """
    from core import redis as redis_client

    if redis_client is None:
        return True  # Redis unavailable — allow upload but skip locking

    payload = json.dumps(
        {
            "type": upload_type,
            "started_at": datetime.now(
                pytz.timezone("Asia/Kolkata")
            ).isoformat(),
        }
    )
    # SET NX (only set if key doesn't exist) with EX TTL — atomic
    acquired = redis_client.set(UPLOAD_LOCK_KEY, payload, ex=UPLOAD_LOCK_TTL, nx=True)
    return bool(acquired)


def _release_upload_lock():
    """Release the global upload lock immediately."""
    from core import redis as redis_client

    if redis_client is not None:
        redis_client.delete(UPLOAD_LOCK_KEY)


def _get_upload_lock_status() -> dict:
    """Return current lock state as a plain dict.

    Returns: { locked: bool, type: str|None, started_at: str|None }
    """
    from core import redis as redis_client

    if redis_client is None:
        return {"locked": False, "type": None, "started_at": None}

    raw = redis_client.get(UPLOAD_LOCK_KEY)
    if raw:
        try:
            data = json.loads(raw)
            return {
                "locked": True,
                "type": data.get("type"),
                "started_at": data.get("started_at"),
            }
        except Exception:
            return {"locked": True, "type": None, "started_at": None}

    return {"locked": False, "type": None, "started_at": None}

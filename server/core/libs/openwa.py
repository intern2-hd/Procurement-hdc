"""
core/libs/openwa.py
-------------------
OpenWA REST API integration for WhatsApp messaging.

Supports:
- Sending to multiple groups or individual phone numbers (list or comma-separated string)
- @mentions support for tagging specific users in group messages
- Configurable defaults from .env (OPENWA_GROUP_IDS / OPENWA_GROUP_ID) with per-call override
- Automatic JID normalization (e.g., "7016898637" -> "917016898637@c.us", groups "@g.us")
"""

from __future__ import annotations

import logging
import os
import requests

logger = logging.getLogger(__name__)


def _cfg(key: str, default: str = "") -> str:
    """Return an environment variable, falling back to *default*."""
    return os.getenv(key, default).strip()


def normalize_chat_id(target: str) -> str:
    """
    Normalizes a phone number or group ID into a standard WhatsApp JID:
    - Group IDs (ending in @g.us) are preserved.
    - Existing JIDs (ending in @c.us or @lid) are preserved.
    - 10-digit Indian phone numbers (e.g. "7016898637") become "917016898637@c.us".
    - 12-digit numbers starting with 91 become "91... @c.us".
    """
    val = str(target).strip()
    if not val:
        return ""
    if "@" in val:
        return val
    # Strip any leading +, spaces, or dashes
    digits = "".join(filter(str.isdigit, val))
    if len(digits) == 10:
        return f"91{digits}@c.us"
    if len(digits) == 12 and digits.startswith("91"):
        return f"{digits}@c.us"
    if len(digits) == 11 and digits.startswith("0"):
        return f"91{digits[1:]}@c.us"
    return f"{digits}@c.us" if digits else val


def parse_chat_targets(targets: list[str] | tuple[str, ...] | str | None) -> list[str]:
    """
    Parses chat targets from a list, tuple, or comma-separated string,
    falling back to OPENWA_GROUP_IDS / OPENWA_GROUP_ID in .env.
    """
    if targets is None:
        raw_env = _cfg("OPENWA_GROUP_IDS") or _cfg("OPENWA_GROUP_ID")
        targets = [t.strip() for t in raw_env.split(",") if t.strip()]
    elif isinstance(targets, str):
        targets = [t.strip() for t in targets.split(",") if t.strip()]

    cleaned = []
    for t in targets:
        jid = normalize_chat_id(t)
        if jid and jid not in cleaned:
            cleaned.append(jid)
    return cleaned


def parse_mentions(mentions: list[str] | tuple[str, ...] | str | None) -> list[str]:
    """
    Normalizes mention phone numbers/JIDs into valid mention array elements (e.g. 917016898637@c.us).
    """
    if not mentions:
        return []
    if isinstance(mentions, str):
        mentions = [m.strip() for m in mentions.split(",") if m.strip()]
    cleaned = []
    for m in mentions:
        jid = normalize_chat_id(m)
        if jid and jid not in cleaned:
            cleaned.append(jid)
    return cleaned


def send_image_to_whatsapp(
    image_url: str,
    caption: str = "",
    targets: list[str] | tuple[str, ...] | str | None = None,
    mentions: list[str] | tuple[str, ...] | str | None = None,
    *,
    base_url: str | None = None,
    api_key: str | None = None,
    session_id: str | None = None,
) -> bool:
    """
    Sends an image via OpenWA to one or more WhatsApp groups or individuals.

    Args:
        image_url  : Public HTTPS URL of the image.
        caption    : Text caption accompanying the image.
        targets    : Single chat ID/phone or list of IDs (groups '@g.us' or numbers).
                     Defaults to OPENWA_GROUP_IDS / OPENWA_GROUP_ID in .env.
        mentions   : List of phone numbers/JIDs to @mention in the message.
        base_url   : Override OpenWA server URL (defaults to OPENWA_BASE_URL).
        api_key    : Override OpenWA API key (defaults to OPENWA_API_KEY).
        session_id : Override OpenWA session ID (defaults to OPENWA_SESSION_ID).

    Returns:
        True if sent successfully to all targets, False if any failed.
    """
    _base_url   = (base_url   or _cfg("OPENWA_BASE_URL")).rstrip("/")
    _api_key    = api_key    or _cfg("OPENWA_API_KEY")
    _session_id = session_id or _cfg("OPENWA_SESSION_ID")

    chat_targets = parse_chat_targets(targets)
    mention_list = parse_mentions(mentions)

    missing = [k for k, v in {
        "OPENWA_BASE_URL":   _base_url,
        "OPENWA_API_KEY":    _api_key,
        "OPENWA_SESSION_ID": _session_id,
    }.items() if not v]

    if missing:
        logger.error("[OpenWA] Missing required environment variable(s): %s – skipping.", ", ".join(missing))
        return False

    if not chat_targets:
        logger.error("[OpenWA] No valid target group/chat IDs found – skipping.")
        return False

    if not image_url:
        logger.error("[OpenWA] No image_url provided – skipping.")
        return False

    # Force https for all non-localhost URLs (OpenWA's SSRF guard blocks HTTP -> HTTPS redirects)
    if image_url.startswith("http://") and not ("localhost" in image_url or "127.0.0.1" in image_url):
        image_url = "https://" + image_url[len("http://"):]

    endpoint = f"{_base_url}/api/sessions/{_session_id}/messages/send-image"
    headers  = {
        "Authorization": f"Bearer {_api_key}",
        "Content-Type": "application/json",
    }

    all_success = True
    for chat_id in chat_targets:
        payload = {
            "chatId": chat_id,
            "url": image_url,
            "caption": caption,
        }
        if mention_list:
            payload["mentions"] = mention_list

        try:
            print(f"[OpenWA] Sending image to {chat_id} (url: {image_url})")
            logger.info("[OpenWA] Sending image to %s (url: %s, mentions: %s)", chat_id, image_url, mention_list)
            res = requests.post(endpoint, headers=headers, json=payload, timeout=60)
            res.raise_for_status()
            print(f"[OpenWA] Image sent successfully to {chat_id}: HTTP {res.status_code}")
            logger.info("[OpenWA] Image sent successfully to %s: HTTP %s | response: %s", chat_id, res.status_code, res.text[:200])
        except requests.exceptions.HTTPError as exc:
            err_body = getattr(exc.response, "text", "")[:500]
            print(f"[OpenWA] HTTP error sending image to {chat_id}: {exc} | body: {err_body}")
            logger.error("[OpenWA] HTTP error sending image to %s: %s | body: %s", chat_id, exc, err_body)
            all_success = False
        except requests.exceptions.RequestException as exc:
            print(f"[OpenWA] Network error sending image to {chat_id}: {exc}")
            logger.error("[OpenWA] Network error sending image to %s: %s", chat_id, exc)
            all_success = False

    return all_success


def send_text_to_whatsapp(
    text: str,
    targets: list[str] | tuple[str, ...] | str | None = None,
    mentions: list[str] | tuple[str, ...] | str | None = None,
    *,
    base_url: str | None = None,
    api_key: str | None = None,
    session_id: str | None = None,
) -> bool:
    """
    Sends a text message via OpenWA to one or more WhatsApp groups or individuals.

    Args:
        text       : Message text (can include @919876543210 for display).
        targets    : Single chat ID/phone or list of IDs (groups or phone numbers).
        mentions   : List of phone numbers/JIDs to trigger push @mentions.
    """
    _base_url   = (base_url   or _cfg("OPENWA_BASE_URL")).rstrip("/")
    _api_key    = api_key    or _cfg("OPENWA_API_KEY")
    _session_id = session_id or _cfg("OPENWA_SESSION_ID")

    chat_targets = parse_chat_targets(targets)
    mention_list = parse_mentions(mentions)

    endpoint = f"{_base_url}/api/sessions/{_session_id}/messages/send-text"
    headers  = {
        "Authorization": f"Bearer {_api_key}",
        "Content-Type": "application/json",
    }

    all_success = True
    for chat_id in chat_targets:
        payload = {
            "chatId": chat_id,
            "text": text,
        }
        if mention_list:
            payload["mentions"] = mention_list

        try:
            logger.info("[OpenWA] Sending text to %s (mentions: %s)", chat_id, mention_list)
            res = requests.post(endpoint, headers=headers, json=payload, timeout=30)
            res.raise_for_status()
            logger.info("[OpenWA] Text sent successfully to %s: HTTP %s | response: %s", chat_id, res.status_code, res.text[:200])
        except Exception as exc:
            logger.error("[OpenWA] Error sending text to %s: %s", chat_id, exc)
            all_success = False

    return all_success


# Backwards compatibility alias
def send_image_to_group(
    image_url: str,
    caption: str = "",
    targets: list[str] | tuple[str, ...] | str | None = None,
    mentions: list[str] | tuple[str, ...] | str | None = None,
    **kwargs,
) -> bool:
    """Backwards compatible wrapper for send_image_to_whatsapp."""
    return send_image_to_whatsapp(
        image_url=image_url,
        caption=caption,
        targets=targets,
        mentions=mentions,
        **kwargs,
    )

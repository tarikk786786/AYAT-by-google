"""DPAPI-sealed secret sidecar — clean-room implementation.

Stores sensitive values (currently the approval HMAC key) in
``config/secrets.json`` sealed with Windows DPAPI (CryptProtectData,
current-user scope). The plaintext never touches the SQLite DB, so a
copied/shared database cannot be used to forge approval tokens.

Fail-loud contract: on Windows, if sealing or unsealing fails we raise
rather than silently falling back to plaintext storage. Off Windows
(dev/tests on other platforms) an explicit ``plaintext_dev_fallback``
marker is recorded so the weaker posture is visible, never silent.
"""

from __future__ import annotations

import base64
import ctypes
import json
import sys
import threading
from pathlib import Path
from typing import Any, Dict, Optional

_CRYPTPROTECT_UI_FORBIDDEN = 0x01


class _DataBlob(ctypes.Structure):
    _fields_ = [("cbData", ctypes.c_ulong), ("pbData", ctypes.POINTER(ctypes.c_ubyte))]


def _dpapi_protect(data: bytes) -> bytes:
    crypt32 = ctypes.windll.crypt32  # type: ignore[attr-defined]
    blob_in = _DataBlob(len(data), ctypes.cast(data, ctypes.POINTER(ctypes.c_ubyte)))
    blob_out = _DataBlob()
    ok = crypt32.CryptProtectData(
        ctypes.byref(blob_in),
        None,
        None,
        None,
        None,
        _CRYPTPROTECT_UI_FORBIDDEN,
        ctypes.byref(blob_out),
    )
    if not ok:
        raise OSError(f"CryptProtectData failed (GetLastError={ctypes.get_last_error()})")
    try:
        return ctypes.string_at(blob_out.pbData, blob_out.cbData)
    finally:
        ctypes.windll.kernel32.LocalFree(blob_out.pbData)


def _dpapi_unprotect(data: bytes) -> bytes:
    crypt32 = ctypes.windll.crypt32  # type: ignore[attr-defined]
    blob_in = _DataBlob(len(data), ctypes.cast(data, ctypes.POINTER(ctypes.c_ubyte)))
    blob_out = _DataBlob()
    ok = crypt32.CryptUnprotectData(
        ctypes.byref(blob_in),
        None,
        None,
        None,
        None,
        _CRYPTPROTECT_UI_FORBIDDEN,
        ctypes.byref(blob_out),
    )
    if not ok:
        raise OSError(f"CryptUnprotectData failed (GetLastError={ctypes.get_last_error()})")
    try:
        return ctypes.string_at(blob_out.pbData, blob_out.cbData)
    finally:
        ctypes.windll.kernel32.LocalFree(blob_out.pbData)


class SealedSecretsStore:
    """Thread-safe DPAPI-sealed JSON sidecar at ``<data_dir>/config/secrets.json``."""

    def __init__(self, data_dir: Path) -> None:
        self.path = Path(data_dir) / "config" / "secrets.json"
        self._lock = threading.RLock()

    # -- internals ---------------------------------------------------------
    def _load_raw(self) -> Dict[str, Any]:
        if not self.path.exists():
            return {"version": 1, "entries": {}}
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            raise RuntimeError(f"sealed secrets sidecar unreadable: {self.path}: {exc}") from exc
        if not isinstance(data, dict) or not isinstance(data.get("entries"), dict):
            raise RuntimeError(f"sealed secrets sidecar malformed: {self.path}")
        return data

    def _save_raw(self, data: Dict[str, Any]) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(data, indent=2, sort_keys=True), encoding="utf-8")
        tmp.replace(self.path)

    # -- public API ---------------------------------------------------------
    def get(self, key: str) -> Optional[str]:
        with self._lock:
            entry = self._load_raw().get("entries", {}).get(key)
        if entry is None:
            return None
        mode = entry.get("mode")
        blob = base64.b64decode(str(entry.get("sealed", "")))
        if mode == "dpapi_user":
            if sys.platform != "win32":
                raise RuntimeError("DPAPI-sealed secret cannot be read on this platform")
            return _dpapi_unprotect(blob).decode("utf-8")
        if mode == "plaintext_dev_fallback":
            return blob.decode("utf-8")
        raise RuntimeError(f"unknown sealed-secret mode for {key!r}: {mode!r}")

    def set(self, key: str, value: str) -> None:
        raw = value.encode("utf-8")
        if sys.platform == "win32":
            sealed, mode = _dpapi_protect(raw), "dpapi_user"
        else:
            sealed, mode = raw, "plaintext_dev_fallback"
        with self._lock:
            data = self._load_raw()
            data.setdefault("entries", {})[key] = {
                "mode": mode,
                "sealed": base64.b64encode(sealed).decode("ascii"),
            }
            self._save_raw(data)

    def delete(self, key: str) -> bool:
        with self._lock:
            data = self._load_raw()
            existed = data.get("entries", {}).pop(key, None) is not None
            if existed:
                self._save_raw(data)
            return existed

    def has(self, key: str) -> bool:
        with self._lock:
            return key in self._load_raw().get("entries", {})

    def status(self) -> Dict[str, Any]:
        with self._lock:
            entries = self._load_raw().get("entries", {})
        return {
            "path": str(self.path),
            "keys": {k: {"mode": v.get("mode")} for k, v in entries.items()},
            "platform": sys.platform,
        }

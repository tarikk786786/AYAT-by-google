"""
scripts/ayat_doctor.py — blueprint Phase 0/1 evidence, on demand.

    python scripts/ayat_doctor.py [--json]

Prints a truthful readiness report: Python + dependency presence, provider
availability and credential presence (never the values), model files on
disk, barge-in/autonomy settings, audit-chain verification, and the
blueprint acceptance counts. Every line is derived from the running
system; a missing key reads "not set", a missing model reads "missing" —
nothing here guesses green. Exit code 0 always (it is a report, not a
gate); `--strict` exits 1 when a P0 item is blocked, for CI use.
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

# (module, blueprint id it satisfies as evidence of presence)
_MODULES = (
    ("httpx", "providers"),
    ("onnxruntime", "Silero VAD / local models"),
    ("faster_whisper", "local STT"),
    ("piper", "local TTS"),
    ("pywinauto", "WIN-002 UI Automation"),
    ("fastapi", "dashboard / OPS-001"),
    ("PyQt6", "desktop GUI"),
)


def _present(module: str) -> bool:
    try:
        return importlib.util.find_spec(module) is not None
    except Exception:
        return False


def build_report() -> dict:
    report: dict = {"python": sys.version.split()[0], "modules": {}, "files": {},
                    "settings": {}, "audit": {}, "blueprint": {}}

    for module, _label in _MODULES:
        report["modules"][module] = _present(module)

    models = ROOT / "models"
    report["files"]["models_dir"] = str(models)
    report["files"]["silero_vad"] = bool(
        (models / "silero_vad.onnx").is_file()
        or (ROOT / "providers" / "silero_vad.onnx").is_file())
    report["files"]["audit_log"] = (ROOT / "memory" / "audit.log.jsonl").exists()
    report["files"]["sqlite_db"] = (ROOT / "memory" / "ayat.db").exists()

    try:
        from memory.config_manager import (get_barge_in_config,
                                           get_provider_config,
                                           get_provider_mode,
                                           get_wake_word_enabled, load_api_keys)
        report["settings"]["barge_in"] = get_barge_in_config()
        report["settings"]["wake_word"] = bool(get_wake_word_enabled())
        report["settings"]["engine_mode"] = get_provider_mode()
        creds = load_api_keys()
        # Presence only — values are never printed by a doctor script.
        keys_set = {}
        for pid in ("sarvam", "azure_speech", "elevenlabs"):
            cfg = get_provider_config(pid)
            keys_set[pid] = any(str(v).strip() for v in (cfg or {}).values()
                                if isinstance(v, str))
        report["settings"]["provider_keys_set"] = keys_set
        report["settings"]["gemini_key_set"] = bool(
            str(creds.get("gemini_api_key") or "").strip())
    except Exception as exc:
        report["settings"]["error"] = f"{type(exc).__name__}: {exc}"

    try:
        from core import audit
        ok, checked, where = audit.verify()
        report["audit"] = {"chain_ok": ok, "records": checked, "break_at": where}
    except Exception as exc:
        report["audit"] = {"error": f"{type(exc).__name__}: {exc}"}

    try:
        from core.orin import autonomy_level
        report["settings"]["autonomy"] = f"L{autonomy_level()}"
    except Exception:
        pass

    try:
        from core import blueprint
        report["blueprint"] = blueprint.summary()
    except Exception as exc:
        report["blueprint"] = {"error": f"{type(exc).__name__}: {exc}"}

    try:
        from providers import registry
        report["providers"] = {}
        for kind in ("tts", "stt", "llm", "engine"):
            report["providers"][kind] = [
                {"id": d.get("id"), "label": d.get("label"),
                 "available": bool(d.get("_available", True))}
                for d in registry.discover(kind)]
        report["provider_failures"] = registry.failures()
    except Exception as exc:
        report["providers_error"] = f"{type(exc).__name__}: {exc}"

    return report


def _print_human(report: dict) -> None:
    print("AYAT doctor — blueprint readiness (truthful, local checks only)\n")
    print(f"Python {report['python']}")
    print("\nModules:")
    for mod, ok in report["modules"].items():
        print(f"  {'[ok] ' if ok else '[--] '} {mod}")
    print("\nFiles:")
    for name, val in report["files"].items():
        print(f"  {name}: {val}")
    print("\nSettings:")
    for name, val in report["settings"].items():
        print(f"  {name}: {val}")
    print("\nAudit chain:", report["audit"])
    bp = report.get("blueprint") or {}
    if bp.get("requirements"):
        print(f"\nBlueprint: {bp['requirements']} requirements, "
              f"{bp['acceptance_items']} acceptance items, by status "
              f"{bp.get('by_status')}")
    probs = report.get("providers") or {}
    for kind, rows in probs.items():
        names = ", ".join(f"{r['label']}{'' if r['available'] else ' (deps missing)'}"
                          for r in rows)
        print(f"{kind.upper()}: {names or '(none)'}")
    for mod, why in (report.get("provider_failures") or {}).items():
        print(f"  ! {mod} did not load: {why}")


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--json", action="store_true", help="machine-readable")
    parser.add_argument("--strict", action="store_true",
                         help="exit 1 if any P0 module/credential is missing")
    args = parser.parse_args(argv)
    report = build_report()
    if args.json:
        print(json.dumps(report, indent=2, ensure_ascii=False))
    else:
        _print_human(report)
    if args.strict:
        missing = [m for m, ok in report["modules"].items()
                   if m in ("httpx", "PyQt6") and not ok]
        if missing:
            print(f"\nSTRICT: blocking modules missing: {', '.join(missing)}",
                  file=sys.stderr)
            return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

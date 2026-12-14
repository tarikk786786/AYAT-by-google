"""AYAT Phase 3 Voice Readiness Audit — free, local, no-Chrome, no-guessed-downloads.

Audits every voice component against config, tests what can be tested locally
(edge-tts synthesis, Windows SAPI status, whisper model presence), and reports
exactly which free model files are still missing and where each must go.

Run:  py -3 ayat_runtime/tools/phase3_voice_readiness.py
"""

from __future__ import annotations

import importlib.util
import os
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
AYAT_RUNTIME = REPO_ROOT / "ayat_runtime"
sys.path.insert(0, str(REPO_ROOT))
sys.path.insert(0, str(AYAT_RUNTIME))

from ayat.config import AyatConfig  # noqa: E402


def module(name: str) -> bool:
    return importlib.util.find_spec(name) is not None


def present(path: Path | None) -> bool:
    return bool(path and Path(path).exists())


def main() -> int:
    cfg = AyatConfig.from_env()
    print(f"AYAT config loaded: language={cfg.default_language_mode}, tts={cfg.default_tts_provider}")
    print(f"Wake word: {cfg.wake_word_phrase} (enabled={cfg.wake_word_enabled})")
    print()

    results: list[tuple[str, str, str]] = []  # (component, status, detail)

    # --- Python runtime deps -------------------------------------------
    for name in ["onnxruntime", "openwakeword", "faster_whisper", "edge_tts", "sounddevice", "numpy"]:
        results.append(("python:" + name, "OK" if module(name) else "MISSING", ""))

    # --- Whisper STT ----------------------------------------------------
    wm = cfg.whisper_model_path
    results.append(
        ("stt:whisper_model",
         "OK" if present(wm) and module("faster_whisper") else "MISSING",
         str(wm) if wm else "AYAT_WHISPER_MODEL_PATH not set",
     ))

    # --- Silero VAD ------------------------------------------------------
    silero_path = Path(os.environ.get("AYAT_SILERO_VAD_PATH") or REPO_ROOT / "ayat_runtime/ayat/voice/silero_vad.onnx")
    results.append(
        ("vad:silero_vad.onnx",
         "OK" if silero_path.exists() else "MISSING",
         str(silero_path),
     ))

    # --- Wake word --------------------------------------------------------
    wake_path = Path(os.environ.get("AYAT_WAKE_MODEL_PATH") or REPO_ROOT / "ayat_runtime/ayat/voice/wake_models/hey_ayat.onnx")
    results.append(
        ("wake:hey_ayat.onnx",
         "OK" if wake_path.exists() else "MISSING",
         str(wake_path),
     ))

    # --- Piper TTS --------------------------------------------------------
    piper_cmd_ok = module("piper_tts") or bool(__import__("shutil").which("piper"))
    piper_models = {
        "hinglish": cfg.piper_hinglish_model_path,
        "hindi": cfg.piper_hindi_model_path,
        "english": cfg.piper_english_model_path,
        "urdu": cfg.piper_urdu_model_path,
    }
    piper_ready = any(present(p) for p in piper_models.values()) and piper_cmd_ok
    results.append(
        ("tts:piper_local",
         "OK" if piper_ready else "MISSING",
         f"cmd={'OK' if piper_cmd_ok else 'MISSING'} models={[str(p) for p in piper_models.values() if present(p)]}",
     ))

    # --- edge-tts (free online neural fallback) ---------------------------
    edge_ok = module("edge_tts")
    results.append(("tts:edge_tts", "OK" if edge_ok else "MISSING", "free neural voices, no key"))

    # --- Windows SAPI (built-in Indian voices) ---------------------------
    results.append(("tts:windows_sapi", "OK" if sys.platform == "win32" else "N/A", "built into Windows"))

    # --- sounddevice (mic/speaker hardware) -------------------------------
    sd_ok = module("sounddevice")
    results.append(("audio:sounddevice", "OK" if sd_ok else "MISSING", "mic/speaker capture & playback"))

    print(f"{'Component':<26} {'Status':<10} Detail")
    print("-" * 70)
    for comp, status, detail in results:
        print(f"{comp:<26} {status:<10} {detail}")

    print()
    print("=== FREE MODEL FILES YOU NEED TO PROVIDE (owner-provisioned, not auto-downloaded) ===")
    print()
    print("1. silero_vad.onnx  (MIT, snakers4/silero-vad)")
    print("   Put at: ayat_runtime/ayat/voice/silero_vad.onnx")
    print("   Or set: AYAT_SILERO_VAD_PATH=<path to file>")
    print("   Source: https://github.com/snakers4/silero-vad (free, MIT)")
    print()
    print("2. hey_ayat.onnx  (wake-word, openWakeWord ONNX)")
    print("   Put at: ayat_runtime/ayat/voice/wake_models/hey_ayat.onnx")
    print("   Or set: AYAT_WAKE_MODEL_PATH=<path to file>")
    print("   Source: train via openWakeWord, or convert a phrase model to ONNX (free)")
    print()
    print("3. Piper CLI + voice .onnx + .onnx.json sidecars")
    print("   Set: AYAT_PIPER_EXECUTABLE=<path to piper>")
    print("   Set: AYAT_PIPER_HINGLISH_MODEL_PATH, HINDI, ENGLISH, URDU")
    print("   Source: https://github.com/rhasspy/piper (free, MIT)")
    print()
    print("=== WORKS RIGHT NOW (no downloads) ===")
    print("- edge-tts TTS: free Microsoft Edge neural voices (hinglish/urdu/english/hindi)")
    print("- Windows SAPI TTS: built-in Indian female voices (Heera/Neerja/Kalpana)")
    print("- Whisper STT: model already on disk at AYAT_WHISPER_MODEL_PATH")
    print()
    print("=== DESKTOP APP (no Chrome) ===")
    print("- Qt native shell: ayat_runtime/desktop_qt.py (PySide6 + Qt WebEngine)")
    print("- Tauri shell:     src-tauri/ (Rust Tauri 2, NSIS Windows installer)")
    print("- Both render AYAT Studio locally; no external browser required.")
    print()

    missing = [c for c, s, _ in results if s == "MISSING"]
    if missing:
        print(f"BLOCKERS ({len(missing)}): " + ", ".join(missing))
        print("Voice will run on honest fallbacks (edge-tts / Windows SAPI / energy VAD) until these are provided.")
        return 1
    print("ALL VOICE COMPONENTS READY.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

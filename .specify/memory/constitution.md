# AYAT Constitution (Spec Kit)

1. **Single Windows Desktop Application**: AYAT launches as a standalone Windows desktop application (`AYAT.exe` / WebView2 app window) without opening a separate browser tab.
2. **Single Authoritative Runtime**: One Python runtime (`ayat_runtime/daemon.py` via `server.ts` gateway), one SQLite FTS5 memory store (`ayat_runtime/data/ayat.sqlite3`), one task/tool execution path, and one permission & audit system.
3. **Spoken-Language Contract**: Spoken conversation is **Hinglish and Urdu only** using local feminine voices (`hi_IN-priyamvada-medium.onnx` / `ur_PK-aegis_female-medium.onnx` or `edge-tts` fallback where configured). Written UI stays English; conversation displays Latin script (including Roman Urdu) and Urdu script with `<bdi>` isolation. Existing older conversation history is preserved.
4. **Free & Local-First**: Core functionality runs with free, license-compatible open-source components without mandatory paid APIs, subscriptions, Ollama, or dedicated GPUs.
5. **Identity & Honesty**: Branded **AYAT · Made by Tarik** (never JARVIS). Companion is warm, caring, expressive, and respectful. Avatars/waveforms/status indicators reflect real runtime events. Zero simulated success or fabricated live states.
6. **Safety & Data Preservation**: Every consequential action (L1–L3) requires explicit owner approval; Emergency Stop interrupts active speech and cancels supported operations. User data, settings, and memory survive upgrades and migrations.

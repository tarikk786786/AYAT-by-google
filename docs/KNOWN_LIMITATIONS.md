# AYAT Studio — Known Limitations & Explicit Environment Boundaries

Per AYAT's zero-fake-success policy, every item below is documented from the current Windows host verification, not from an older cloud snapshot.

1. **Local brain reply (`PARTIAL`):**
   - `AYAT_LOCAL_ONLY_MODE` stays enabled, so AYAT does not silently fall back to cloud providers.
   - `qwen2.5:3b` is now loaded. `/api/chat` and `/api/chat/stream` returned live Ollama replies on this host.
   - The small local model can still produce awkward Hinglish. AYAT now rejects Devanagari and unsolicited Namaskar/Namaste replies and retries once. If the retry still breaks the language rule, the model text is kept and the UI reports the policy miss.
   - Closing the browser mid-stream cancels the turn. The user message stays in history and no assistant reply is stored.
2. **Local speech output (`PARTIAL`):**
   - Faster-Whisper can transcribe a local WAV fixture on this host.
   - English Indian female speech can use the installed Windows voice Microsoft Heera when synthesis is requested. That produces a local WAV. Speaker playback and hardware listening remain unverified.
   - Hindi and Hinglish still have no local Indian female voice. Heera is English-only and is not used as a Hindi or Hinglish substitute.
   - Piper is not ready. Priyamvada and other Hindi Piper voices were not installed because their dataset license chain is not fully cleared.
   - `/api/voice/synthesize` returns `not_configured` for Hindi, Hinglish, and Urdu until a reviewed local voice is present.
3. **Microphone and speaker acceptance (`NOT_HARDWARE_VERIFIED`):**
   - Windows audio devices were detected and the default microphone stream opened.
   - Captured microphone levels stayed near silence, and local STT returned `no_speech_detected` for those captures.
   - Default-output playback of a generated fixture completed, but that is not proof that AYAT's Piper voice was heard.
   - Always-on wake word, barge-in against live speech, and Hinglish/Urdu microphone accuracy remain unverified.
4. **Windows desktop control and packaging (`NOT_VERIFIED_ON_THIS_HOST`):**
   - `pywinauto` was not installed in the runtime Python used for this session.
   - A Windows EXE was not built or launched during this verification.
   - Existing PyInstaller / PySide6 packaging remains the project approach. Tauri was not added.
5. **Cloud speech and provider keys:**
   - Some cloud provider credentials are present on the server, but local-only mode ignores them for chat.
   - Cloud STT was reported configured and cloud TTS was not. Keys stay server-side and are not treated as the offline voice path.
6. **Gateway rate limit:**
   - The local gateway limits requests to 120 per minute per IP. Rapid repeated browser probes can return HTTP 429 and the UI then shows a disconnected or preview state instead of inventing a live connection.
7. **Factory execution:**
   - Proposal approval can prepare isolated artifacts. `executionAllowed` remains false. Generated code is not executed on the host.
   - Docker CLI is installed, but the Docker Desktop daemon was unreachable. `/api/factory/sandbox` reports `blocked_sandbox_daemon_unreachable`.
8. **Desktop packaging and optional frontend libraries:**
   - Existing PyInstaller / PySide6 packaging remains the project approach. Tauri was not added.
   - shadcn/ui, React Three Fiber, tsParticles, three-vrm, assistant-ui, and AG-UI were not added. The current React/Vite/Tailwind/Motion/Three stack already covers the live companion, streaming chat, and visual modes.
9. **Frontend bundle:**
   - The production main bundle is about 6.5 MB uncompressed because Monaco and the studio screens ship together. This is measured, not claimed as optimized.

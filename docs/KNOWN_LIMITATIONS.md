# AYAT Studio — Known Limitations & Explicit Environment Boundaries

Per AYAT's zero-fake-success policy, every item below is documented from the current Windows host verification, not from an older cloud snapshot.

1. **Local brain reply (`BLOCKED_BY_MISSING_LOCAL_MODEL`):**
   - `AYAT_LOCAL_ONLY_MODE` stays enabled, so AYAT does not silently fall back to cloud providers.
   - Ollama is installed and listening, but `qwen2.5:3b` was still downloading during this verification. `/api/chat` reached the Python brain and failed with the local model unavailable.
2. **Local speech output (`BLOCKED_BY_VOICE_LICENSE_AND_ASSETS`):**
   - Faster-Whisper can transcribe a local WAV fixture on this host.
   - Piper is not ready. No Hinglish or Urdu voice with a fully reviewed license chain was configured, and AYAT does not substitute another language's voice.
   - `/api/voice/synthesize` returns `not_configured` until a reviewed local voice and Piper runtime are present.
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

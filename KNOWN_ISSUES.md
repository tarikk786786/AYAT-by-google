# AYAT — Known Issues (2026-12-14 Phase 0)

- **P0-1 FIXED:** plain-HTTP → HTTPS socket silently hung gateway. Handlers added in server.ts; process 11148 killed & server restarted on pid 30252.
- **P0-2 FIXED (live verified): brain chat end-to-end.** `AYAT_LOCAL_ONLY_MODE=false` in `.env` enables configured provider chain (`gemini`, `groq`, `openrouter`, `deepseek`, `nvidia_nim`, `huggingface`). `POST /api/chat` and `POST /api/chat/stream` return verified Hinglish responses from `gemini-2.5-flash` in 1.1s.
- **P0-3 OPEN: pywinauto absent in daemon interpreter (py -3 / 3.14).** Desktop control honestly blocked (`pywinauto:false`). Owner action: install into 3.14 env or pin `AYAT_PYTHON` to 3.12 dev env. Not installed by agent (host policy).
- **P0-4 OPEN: local speech models not provisioned.** whisper model file present at `.env` path but `faster_whisper` only in daemon interpreter 3.14 → STT ready=False; no Piper voices configured; `silero_vad.onnx` + `hey_ayat.onnx` absent. Mic capture ✔ (RMS probe), everything downstream honest-unavailable.
- **P0-5 FIXED:** stale TS test expected query-string tokens; updated to assert header-only auth. 17/17 pass.
- Physical voice acceptance VOICE-01/03/04 not run: no spoken Hinglish/Urdu STT, no TTS playback, no physical barge-in wake room test — gated on P0-3/P0-4 provisioning.
- **Watch:** gateway binds 0.0.0.0 with vault inactive — LAN-reachable. Owner passcode claim recommended before non-loopback use.
- repowise/insforge MCPs unavailable this session (connect timeout) — audit done with direct tools; no capability claimed from them.

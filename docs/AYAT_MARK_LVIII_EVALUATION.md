# Mark-LVIII Evaluation for AYAT

Source: https://github.com/FatihMakes/Mark-LVIII  
Inspected: 2026-12-12

## Decision

Mark-LVIII was evaluated as a candidate backend, not adopted as AYAT's runtime.

AYAT keeps one authoritative Python brain, one Studio gateway, and one memory store. Mark-LVIII is not copied into AYAT and is not started as a second companion process.

## License and cost

- Mark-LVIII `LICENSE` is Creative Commons Attribution-NonCommercial 4.0.
- Commercial use is not permitted.
- GitHub reports the license as `NOASSERTION` / Other.
- The default conversation engine is Gemini Live, which needs a Google API key. AYAT's local-only mode does not silently fall back to that cloud path.
- Local Whisper + Piper exists in Mark-LVIII as an optional pipeline. AYAT already has its own Faster-Whisper and Piper adapters.

## What was reused

Only architectural ideas, reimplemented in AYAT's own code:

- Keep speech, language model, and voice as separate local adapters.
- Do not hide missing voice assets behind a fake success state.
- Keep tool and provider selection explicit.

## What was not reused

- Mark-LVIII source files
- Gemini Live as AYAT's default brain
- Mark-LVIII UI, plugin host, or computer-control loop
- Any paid or key-gated voice path

## Companion and voice outcome

AYAT's backend now treats the companion as a loving, caring, affectionate Indian girl AI persona and accepts Hinglish, Hindi, English, and Urdu.

Local Indian female English speech can use the installed Windows OneCore voice `Microsoft Heera - English (India)` when that voice is present. Hindi and Hinglish still require a reviewed local Hindi female voice. AYAT does not speak Hindi or Hinglish with Heera, Zira, or any male voice.

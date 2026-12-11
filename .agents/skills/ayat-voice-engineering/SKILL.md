---
name: ayat-voice-engineering
description: Maintain Silero VAD, wake-word detection, true sub-200ms barge-in queue flushing, and strict Hinglish/Urdu spoken policy.
domain: voice
version: 1
license: Apache-2.0
---

# ayat-voice-engineering (v1)

## Activation Criteria
voice, vad, barge-in, tts, stt, wake word, hinglish, urdu

## Required Context
ayat_runtime/ayat/voice/pipeline.py, AgentVoiceDock.tsx, VoiceLabScreen.tsx.

## Permitted Operations
- tune echo threshold
- test barge-in frames
- verify Hinglish/Urdu policy

## Forbidden Operations
- speak Arabic or Hindi/English outside policy
- fake mic audio waveforms

## Expected Target Files
- `ayat_runtime/ayat/voice/pipeline.py`
- `src/components/AgentVoiceDock.tsx`

## Execution Instructions
Keep speaker echo floor rejection active, flush queued TTS chunks deterministically on barge-in, and enforce spoken language checks.

## Validation Command
`PYTHONPATH=ayat_runtime npm run test:python`

## Failure Recovery Procedure
Reset voice state machine to idle if audio driver disconnects.

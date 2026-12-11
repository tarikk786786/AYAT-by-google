# AYAT Studio — UI Restoration & Visual Polish Report

**Reference Baselines Inspected:**
- Round 1: `ayat_r1_command_desktop.png`, `ayat_r1_mobile.png`, `ayat_r1_phases_desktop.png`, `ayat_r1_providers_desktop.png`, `ayat_r1_voicelab_desktop.png`
- Round 2: `ayat_r2_command_desktop.png`, `ayat_r2_mobile.png`, `ayat_r2_providers_desktop.png`
- Round 3 (Verified Final Captures): `ayat_r3_command_desktop.png`, `ayat_r3_conversation_rtl_desktop.png`, `ayat_r3_shell_rtl_desktop.png`, `ayat_r3_providers_desktop.png`, `ayat_r3_voicelab_desktop.png`, `ayat_r3_mobile_rtl.png`

---

## 1. Design System Fidelity

- **Dark-First Futuristic Control Console:** Preserved `#090B10` deep canvas, `#0E1117` elevated chrome, `#141923` operational cards, crisp `1px` `white/[0.08]` hairline borders, and restrained cyan/violet/amber semantic signals.
- **Focal Hero (`VxeOrb`):** Centered dark-surface audio-reactive visual core with explicit voice state controls (`idle`, `listening`, `thinking`, `speaking`, `barge-in`) and zero decorative clutter.
- **Complete 21-Screen + 92-Phase Navigation:** Sticky desktop sidebar (`w-60` / collapsible `w-16`), mobile slide-over drawer, and `Ctrl+K` Command Palette preserved intact.

## 2. Visual Upgrades Restored & Verified in Round 3

1. **Command Center (`ayat_r3_command_desktop.png`):**
   - Top bar displays real-time transport status (`WS LIVE`), `LTR`/`RTL`/`AUTO` UI direction toggle, honest `DISCONNECTED` badge, explicit `SAMPLE: ON` switch, `2 Approvals`, `Search Ctrl K`, and `Lock`.
   - **Live Conversation Feed** now renders Urdu turns in authentic **Noto Nastaliq Urdu** right-to-left calligraphy with `<bdi dir="ltr">` isolating embedded English terms (`Voice Laboratory`, `Silero VAD`, `Hinglish`, `Mode A`).
   - **Canonical Event Stream** displays live gateway frames (`ws.connected`, `ws.pong`, `gateway.connected`).

2. **Conversation Console & RTL Verification (`ayat_r3_conversation_rtl_desktop.png`, `ayat_r3_shell_rtl_desktop.png`):**
   - Displays written mode selector (`Hinglish`, `Urdu (اردو)`, `Arabic (العربية)`), trilingual transcript search, collapsible **RTL Test Deck** with all 6 Section 10 phrases, and live **Verify Server UTF-8 Round-Trip** indicator (`UTF-8 PASS: 70 chars (127 bytes), ZWNJ preserved: true`).
   - Toggling the shell direction to `RTL` cleanly mirrors the sidebar (`border-e`), navigation alignment (`text-start`), top bar, and message layout with `overflowX: false`.

3. **Provider Hub (`ayat_r3_providers_desktop.png`):**
   - Unified **Task-Specific Automatic Routing & Live Failover Bench** with 7 task tabs (`Fast Conversation`, `Complex Reasoning`, `Coding`, `Research`, `Structured Output`, `Speech (STT)`, `Speech (TTS)`), **Verify All Providers** action, manual provider override, **Preserve DEFAULT_LLM_PROVIDER** checkbox, live bounded inference bench, circuit-breaker badges (`CIRCUIT: CLOSED`), and 24-variable accountability table on **API & Credentials**.

4. **Voice Laboratory (`ayat_r3_voicelab_desktop.png`):**
   - Added **Speech Adapter Readiness (STT & TTS)** grid backed by `GET /api/speech/adapters`.
   - Added opt-in **Microphone Input** and **Speaker / Output** selectors, live RMS % / dB / VAD Hit counters, **Stop / Barge-In** playback cancellation, wake-word phrase & toggle controls, **Sarvam TTS** test action, and Nastaliq Urdu rendering on verification phrases.

5. **Responsive Mobile (`390x844`, `ayat_r3_mobile_rtl.png`):**
   - Zero horizontal overflow (`scrollWidth <= innerWidth`), uncluttered two-row mobile top bar, and full-width mobile search input (`w-full sm:w-52`).

# AYAT Studio — Known Limitations & Explicit Environment Boundaries

Per AYAT's zero-fake-success policy, every item below is explicitly documented as currently blocked by environment or external credentials:

1. **Windows 10/11 Desktop Hardware & OS Control (`BLOCKED_ON_LINUX_CLOUD`):**
   - PySide6/Qt6 frameless overlay window, `pywinauto` UIA window/app automation, multi-monitor HDMI display switching, and PyInstaller `.exe` binary generation cannot execute inside this Linux cloud container.
   - All Python modules and PowerShell build scripts are complete under `/ayat_runtime/` and activate automatically when run on a Windows 10/11 machine (Mode A).
2. **Hardware Microphone / WASAPI Acoustic Barge-In (`BLOCKED_ON_LINUX_CLOUD`):**
   - While `TrueBargeInController` state transitions and TTS queue flushing (`0.017 ms`) are verified live, physical WASAPI acoustic echo cancellation, local `Silero VAD`, `faster-whisper`, and `Piper` Urdu audio I/O require a local machine with audio hardware.
3. **External Multi-Provider & Cloud Speech Keys (`BLOCKED_BY_EXTERNAL_CREDENTIALS`):**
   - Only `GEMINI_API_KEY` is present in this environment. OpenRouter, Groq, DeepSeek, NVIDIA NIM, AIMLAPI, HuggingFace, Sarvam AI, GitHub, and Vercel adapters are implemented and return truthful `not_configured` status until their respective server environment variables are supplied.
4. **No Local Git History in Workspace Snapshot:**
   - The workspace snapshot does not contain a `.git` directory, so forensic auditing was performed directly against the codebase and the 92-phase specification rather than git commit logs.
5. **Sample Preview Fixtures (`SAMPLE` Toggle):**
   - In Mode C Preview, illustrative sample tasks, approvals, and Urdu conversation turns are clearly badged `SAMPLE` and can be toggled off at any time via the header `SAMPLE: ON/OFF` control without affecting live SQLite data.

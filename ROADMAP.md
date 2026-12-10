# AYAT Studio — Delivery Roadmap

## Immediate Next Milestones (Local Windows Host)

1. **Rotate Shared Keys & Provision Secrets**: Rotate any credentials previously shared in plain text and configure fresh keys in OS Keyring / server Secrets (`GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `DEEPSEEK_API_KEY`, `NVIDIA_API_KEY`, `HUGGINGFACE_TOKEN`, `GITHUB_TOKEN`).
2. **Attach Mode A Local AYAT Python Daemon**: Expose `/health`, `/events`, `/voice`, `/memory`, and `/tasks` on `127.0.0.1:8000` in the existing AYAT Python repo and connect Studio locally.
3. **Execute Phase 74 & Phase 85 Windows Hardware Acceptance**: Record real microphone gain, Silero VAD false-trigger rates, Piper Urdu (`ur_PK-aegis_female-medium`) latency, and live acoustic barge-in metrics on target Windows hardware.
4. **Configure Mode B Paired Remote Relay (Optional)**: Deploy an authenticated outbound HTTPS/WSS relay for mobile companion notifications and remote approval confirmation.
5. **Complete Phase 89 Soak Testing**: Run multi-hour local stability and memory profiling before marking Phase 75 Launch complete.

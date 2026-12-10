# AYAT Studio — Integration Guide

## Connecting Mode A (Local Windows AYAT Host)

1. Run your existing AYAT Python runtime locally listening on loopback `http://127.0.0.1:8000` with a `/health` endpoint.
2. Run AYAT Studio locally (`npm install && npm run dev`) so the server runs on your machine rather than a cloud container.
3. Click the **DISCONNECTED** badge in the top bar and select **Mode A — Local AYAT**, then click **Probe Local Host**.

## Configuring Server-Side API Secrets

Add only the provider keys you intend to use inside **AI Studio Secrets** or a local untracked `.env` file (matching `.env.example`):

- `GEMINI_API_KEY` — Google Gemini (`@google/genai`)
- `GROQ_API_KEY` — Groq LPU LLM & Whisper STT fallback
- `OPENROUTER_API_KEY` — OpenRouter failover gateway
- `DEEPSEEK_API_KEY` — DeepSeek reasoning & code
- `NVIDIA_API_KEY` — NVIDIA NIM endpoints
- `HUGGINGFACE_TOKEN` — Hugging Face read-only Hub token
- `GITHUB_TOKEN` — Least-privilege GitHub fine-grained PAT (read-only default)
- `SARVAM_API_KEY` — Optional Hinglish voice specialist

> **Security Reminder:** If any API keys or tokens were ever pasted in plain text or chat history, rotate/revoke them at the provider portal and store the fresh keys exclusively in your secret manager.

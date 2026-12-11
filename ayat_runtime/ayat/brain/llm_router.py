"""
AYAT Centralized Python LLM Provider Router & Real Inference Client

- Single authoritative LLM routing layer owned by Python AYAT runtime.
- Supports Gemini, OpenRouter, Groq, DeepSeek, NVIDIA NIM, AIMLAPI, HuggingFace, Sarvam.
- Enforces HTTPS-only SSRF host allowlisting on configured base URLs.
- Implements per-provider circuit breakers, bounded retries, timeouts, fallback chain,
  real provider token usage accounting (never fabricated), and latency tracking.
"""

from __future__ import annotations

import ipaddress
import json
import os
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from typing import Any, Callable, Dict, List, Optional, Tuple

from ayat.security.permissions import redact_secrets


@dataclass
class ProviderSpec:
    provider_id: str
    label: str
    env_vars: Tuple[str, ...]
    base_url_env: Optional[str]
    default_base_url: str
    allowed_hosts: Tuple[str, ...]
    default_model: str
    context_window: int
    capabilities: Tuple[str, ...]
    protocol: str  # "gemini" | "openai_compat" | "huggingface" | "ollama"


PROVIDER_SPECS: Dict[str, ProviderSpec] = {
    "ollama": ProviderSpec(
        provider_id="ollama",
        label="Ollama (Local)",
        env_vars=(),
        base_url_env="AYAT_OLLAMA_BASE_URL",
        default_base_url="http://127.0.0.1:11434",
        allowed_hosts=("127.0.0.1", "localhost", "::1"),
        default_model="qwen2.5:3b",
        context_window=32_768,
        capabilities=("chat", "reasoning", "tools", "offline", "local_only"),
        protocol="ollama",
    ),
    "gemini": ProviderSpec(
        provider_id="gemini",
        label="Google Gemini",
        env_vars=("GEMINI_API_KEY",),
        base_url_env=None,
        default_base_url="https://generativelanguage.googleapis.com/v1beta",
        allowed_hosts=("generativelanguage.googleapis.com",),
        default_model="gemini-2.5-flash",
        context_window=1_000_000,
        capabilities=("chat", "reasoning", "tools", "multilingual"),
        protocol="gemini",
    ),
    "openrouter": ProviderSpec(
        provider_id="openrouter",
        label="OpenRouter",
        env_vars=("OPENROUTER_API_KEY",),
        base_url_env="OPENROUTER_BASE_URL",
        default_base_url="https://openrouter.ai/api/v1",
        allowed_hosts=("openrouter.ai",),
        default_model="openai/gpt-4o-mini",
        context_window=128_000,
        capabilities=("chat", "reasoning", "tools", "fallback"),
        protocol="openai_compat",
    ),
    "groq": ProviderSpec(
        provider_id="groq",
        label="Groq",
        env_vars=("GROQ_API_KEY",),
        base_url_env="GROQ_BASE_URL",
        default_base_url="https://api.groq.com/openai/v1",
        allowed_hosts=("api.groq.com",),
        default_model="llama-3.3-70b-versatile",
        context_window=128_000,
        capabilities=("chat", "fast_inference", "stt"),
        protocol="openai_compat",
    ),
    "deepseek": ProviderSpec(
        provider_id="deepseek",
        label="DeepSeek",
        env_vars=("DEEPSEEK_API_KEY",),
        base_url_env="DEEPSEEK_BASE_URL",
        default_base_url="https://api.deepseek.com/v1",
        allowed_hosts=("api.deepseek.com",),
        default_model="deepseek-chat",
        context_window=64_000,
        capabilities=("chat", "reasoning", "coding"),
        protocol="openai_compat",
    ),
    "nvidia_nim": ProviderSpec(
        provider_id="nvidia_nim",
        label="NVIDIA NIM",
        env_vars=("NVIDIA_API_KEY",),
        base_url_env="NVIDIA_BASE_URL",
        default_base_url="https://integrate.api.nvidia.com/v1",
        allowed_hosts=("integrate.api.nvidia.com",),
        default_model="meta/llama-3.1-70b-instruct",
        context_window=128_000,
        capabilities=("chat", "reasoning"),
        protocol="openai_compat",
    ),
    "aimlapi": ProviderSpec(
        provider_id="aimlapi",
        label="AIMLAPI",
        env_vars=("AIMLAPI_API_KEY",),
        base_url_env=None,
        default_base_url="https://api.aimlapi.com/v1",
        allowed_hosts=("api.aimlapi.com",),
        default_model="gpt-4o-mini",
        context_window=128_000,
        capabilities=("chat", "fallback"),
        protocol="openai_compat",
    ),
    "huggingface": ProviderSpec(
        provider_id="huggingface",
        label="Hugging Face",
        env_vars=("HUGGINGFACE_TOKEN",),
        base_url_env=None,
        default_base_url="https://router.huggingface.co/v1",
        allowed_hosts=("router.huggingface.co", "api-inference.huggingface.co"),
        default_model="Qwen/Qwen2.5-72B-Instruct",
        context_window=32_768,
        capabilities=("chat", "open_models"),
        protocol="openai_compat",
    ),
    "sarvam": ProviderSpec(
        provider_id="sarvam",
        label="Sarvam AI",
        env_vars=("SARVAM_API_KEY",),
        base_url_env=None,
        default_base_url="https://api.sarvam.ai/v1",
        allowed_hosts=("api.sarvam.ai",),
        default_model="sarvam-m",
        context_window=32_768,
        capabilities=("chat", "indic_voice", "hinglish"),
        protocol="openai_compat",
    ),
}


def validate_ollama_url(url: str) -> Tuple[bool, str]:
    """Allow plain HTTP only to an explicit loopback Ollama endpoint; reject redirects and remote hosts."""
    try:
        parsed = urllib.parse.urlparse(url.strip())
        host = (parsed.hostname or "").lower()
        port = parsed.port
    except ValueError:
        return False, "Malformed local Ollama URL"

    if parsed.scheme != "http":
        return False, "Local Ollama must use HTTP on loopback; remote HTTPS endpoints are not accepted here."
    if host not in ("127.0.0.1", "localhost", "::1"):
        return False, "Ollama endpoint must resolve to an explicit loopback hostname."
    if parsed.username or parsed.password or parsed.query or parsed.fragment:
        return False, "Ollama URL must not contain credentials, query parameters, or fragments."
    if parsed.path not in ("", "/"):
        return False, "Ollama base URL must not contain an API path."
    if port is not None and not (1 <= port <= 65535):
        return False, "Ollama port is outside the valid TCP range."
    url_host = f"[{host}]" if ":" in host else host
    return True, f"http://{url_host}{':' + str(port) if port else ''}"


def validate_provider_url(url: str, allowed_hosts: Tuple[str, ...]) -> Tuple[bool, str]:
    """Strict HTTPS & host allowlist check preventing SSRF to loopback/private/metadata IPs."""
    try:
        parsed = urllib.parse.urlparse(url.strip())
    except ValueError:
        return False, "Malformed URL"

    if parsed.scheme != "https":
        return False, f"Only HTTPS endpoints are permitted for external LLM providers (got {parsed.scheme!r})"

    host = (parsed.hostname or "").lower()
    if not host:
        return False, "Missing hostname"

    if host in ("localhost", "127.0.0.1", "::1", "0.0.0.0", "169.254.169.254") or host.endswith((".local", ".internal")):
        return False, f"Blocked private/loopback host: {host}"

    try:
        ip_obj = ipaddress.ip_address(host)
        if ip_obj.is_private or ip_obj.is_loopback or ip_obj.is_link_local or ip_obj.is_reserved:
            return False, f"Blocked non-public IP address: {host}"
    except ValueError:
        pass

    if host not in allowed_hosts:
        return False, f"Host '{host}' is outside allowlisted provider domains ({', '.join(allowed_hosts)})"

    return True, url.strip().rstrip("/")


class _NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req: Any, fp: Any, code: int, msg: str, headers: Any, newurl: str) -> Any:
        raise urllib.error.HTTPError(newurl, code, "Redirects blocked on provider requests (SSRF policy)", headers, fp)


@dataclass
class CircuitStats:
    failures: int = 0
    open_until: float = 0.0
    requests_total: int = 0
    requests_succeeded: int = 0
    requests_failed: int = 0
    prompt_tokens: int = 0
    completion_tokens: int = 0
    last_latency_ms: float = 0.0
    last_error: Optional[str] = None


class PythonLlmRouter:
    """Centralized multi-provider LLM router owned by the Python AYAT Brain."""

    def __init__(self) -> None:
        self._circuits: Dict[str, CircuitStats] = {pid: CircuitStats() for pid in PROVIDER_SPECS}
        self._opener = urllib.request.build_opener(_NoRedirectHandler)

    def _get_api_key(self, spec: ProviderSpec) -> Optional[str]:
        for name in spec.env_vars:
            val = os.environ.get(name, "").strip()
            if val:
                return val
        return None

    def _get_base_url(self, spec: ProviderSpec) -> Tuple[bool, str]:
        raw = os.environ.get(spec.base_url_env, "").strip() if spec.base_url_env else ""
        candidate = raw or spec.default_base_url
        if spec.protocol == "ollama":
            return validate_ollama_url(candidate)
        return validate_provider_url(candidate, spec.allowed_hosts)

    @staticmethod
    def _local_only_mode() -> bool:
        return os.environ.get("AYAT_LOCAL_ONLY_MODE", "true").strip().lower() not in ("0", "false", "no", "off")

    def configured_providers(self) -> List[str]:
        local_enabled = os.environ.get("AYAT_OLLAMA_ENABLED", "true").strip().lower() not in ("0", "false", "no", "off")
        ollama_url_ok, _ = self._get_base_url(PROVIDER_SPECS["ollama"])
        ollama_ready = local_enabled and ollama_url_ok
        if self._local_only_mode():
            return ["ollama"] if ollama_ready else []
        configured: List[str] = ["ollama"] if ollama_ready else []
        configured.extend(
            pid for pid, spec in PROVIDER_SPECS.items()
            if pid != "ollama" and self._get_api_key(spec)
        )
        return configured

    def provider_summary(self) -> List[Dict[str, Any]]:
        now = time.time()
        out: List[Dict[str, Any]] = []
        for pid, spec in PROVIDER_SPECS.items():
            stats = self._circuits[pid]
            configured = pid in self.configured_providers()
            url_ok, url_val = self._get_base_url(spec)
            circuit_state = "open" if stats.open_until > now else "closed"
            out.append(
                {
                    "id": pid,
                    "label": spec.label,
                    "configured": configured,
                    "baseUrlValid": url_ok,
                    "baseUrl": url_val if url_ok else spec.default_base_url,
                    "defaultModel": spec.default_model,
                    "contextWindow": spec.context_window,
                    "capabilities": list(spec.capabilities),
                    "circuitState": circuit_state,
                    "requestsTotal": stats.requests_total,
                    "requestsSucceeded": stats.requests_succeeded,
                    "requestsFailed": stats.requests_failed,
                    "promptTokens": stats.prompt_tokens,
                    "completionTokens": stats.completion_tokens,
                    "lastLatencyMs": round(stats.last_latency_ms, 1),
                    "lastError": stats.last_error,
                }
            )
        return out

    def select_failover_chain(
        self,
        preferred_provider: Optional[str] = None,
        intent: str = "conversation",
    ) -> List[str]:
        configured = self.configured_providers()
        if not configured:
            return []

        intent_priority = {
            "research": ["ollama", "gemini", "openrouter", "deepseek", "groq", "nvidia_nim", "aimlapi", "huggingface", "sarvam"],
            "task_planning": ["ollama", "gemini", "deepseek", "openrouter", "groq", "nvidia_nim", "aimlapi", "huggingface", "sarvam"],
            "conversation": ["ollama", "gemini", "groq", "openrouter", "deepseek", "nvidia_nim", "sarvam", "aimlapi", "huggingface"],
        }.get(intent, ["ollama", "gemini", "openrouter", "groq", "deepseek", "nvidia_nim", "aimlapi", "huggingface", "sarvam"])

        chain: List[str] = []
        if preferred_provider and preferred_provider in configured:
            chain.append(preferred_provider)
        for pid in intent_priority:
            if pid in configured and pid not in chain:
                chain.append(pid)

        now = time.time()
        # Prefer closed circuits first, keep open circuits as last resort only if none closed
        closed = [pid for pid in chain if self._circuits[pid].open_until <= now]
        return closed if closed else chain

    def generate(
        self,
        *,
        system_prompt: str,
        messages: List[Dict[str, str]],
        preferred_provider: Optional[str] = None,
        preferred_model: Optional[str] = None,
        intent: str = "conversation",
        timeout_s: float = 25.0,
        on_chunk: Optional[Callable[[str], None]] = None,
        cancel_event: Optional[threading.Event] = None,
    ) -> Dict[str, Any]:
        if cancel_event and cancel_event.is_set():
            return {
                "ok": False,
                "status": "cancelled",
                "error": "Inference cancelled before dispatch.",
                "attemptedProviders": [],
            }

        chain = self.select_failover_chain(preferred_provider=preferred_provider, intent=intent)
        if not chain:
            local_only = self._local_only_mode()
            return {
                "ok": False,
                "status": "local_provider_unavailable" if local_only else "blocked_by_external_credentials",
                "error": (
                    "Local-only mode is enabled but Ollama is disabled or its loopback URL is invalid."
                    if local_only
                    else "No configured LLM provider credentials were found."
                ),
                "attemptedProviders": [],
            }

        attempted: List[str] = []
        errors: List[str] = []

        for pid in chain:
            if cancel_event and cancel_event.is_set():
                return {
                    "ok": False,
                    "status": "cancelled",
                    "error": "Inference cancelled by owner.",
                    "attemptedProviders": attempted,
                }

            spec = PROVIDER_SPECS[pid]
            api_key = self._get_api_key(spec)
            if spec.protocol == "ollama":
                if os.environ.get("AYAT_OLLAMA_ENABLED", "true").strip().lower() in ("0", "false", "no", "off"):
                    continue
            elif not api_key:
                continue

            url_ok, base_url = self._get_base_url(spec)
            if not url_ok:
                errors.append(f"{pid}: {base_url}")
                continue

            if pid == "ollama":
                model = preferred_model if (preferred_model and preferred_provider == pid) else os.environ.get("AYAT_OLLAMA_MODEL", spec.default_model).strip()
            else:
                model = preferred_model if (preferred_model and pid == preferred_provider) else spec.default_model
            attempted.append(pid)
            stats = self._circuits[pid]
            stats.requests_total += 1
            t0 = time.perf_counter()

            try:
                if spec.protocol == "ollama":
                    res = self._call_ollama(
                        base_url,
                        model,
                        system_prompt,
                        messages,
                        timeout_s,
                        on_chunk=on_chunk,
                        cancel_event=cancel_event,
                    )
                elif spec.protocol == "gemini":
                    res = self._call_gemini(base_url, api_key or "", model, system_prompt, messages, timeout_s)
                else:
                    res = self._call_openai_compat(base_url, api_key or "", model, system_prompt, messages, timeout_s, pid)

                latency_ms = round((time.perf_counter() - t0) * 1000.0, 1)
                if res.get("cancelled") or (cancel_event and cancel_event.is_set()):
                    stats.last_latency_ms = latency_ms
                    return {
                        "ok": False,
                        "status": "cancelled",
                        "error": "Inference cancelled while receiving provider output.",
                        "attemptedProviders": attempted,
                    }
                stats.requests_succeeded += 1
                stats.failures = 0
                stats.open_until = 0.0
                stats.last_latency_ms = latency_ms
                stats.last_error = None
                stats.prompt_tokens += int(res.get("promptTokens") or 0)
                stats.completion_tokens += int(res.get("completionTokens") or 0)

                if cancel_event and cancel_event.is_set():
                    return {
                        "ok": False,
                        "status": "cancelled",
                        "error": "Inference cancelled before streaming response.",
                        "attemptedProviders": attempted,
                    }

                reply_text = str(res.get("reply", "")).strip()
                if on_chunk and reply_text and not res.get("streamed"):
                    # Non-streaming providers receive bounded synthetic chunks after completion.
                    words = reply_text.split(" ")
                    buf: List[str] = []
                    for w in words:
                        if cancel_event and cancel_event.is_set():
                            return {
                                "ok": False,
                                "status": "cancelled",
                                "error": "Response stream cancelled mid-output.",
                                "attemptedProviders": attempted,
                            }
                        buf.append(w)
                        if len(buf) >= 6:
                            on_chunk(" ".join(buf) + " ")
                            buf = []
                    if buf and not (cancel_event and cancel_event.is_set()):
                        on_chunk(" ".join(buf))

                return {
                    "ok": True,
                    "providerId": pid,
                    "model": model,
                    "reply": reply_text,
                    "latencyMs": latency_ms,
                    "usage": {
                        "promptTokens": res.get("promptTokens"),
                        "completionTokens": res.get("completionTokens"),
                        "totalTokens": res.get("totalTokens"),
                        "measuredByProvider": res.get("measuredByProvider", False),
                    },
                    "attemptedProviders": attempted,
                }
            except Exception as exc:  # noqa: BLE001
                latency_ms = round((time.perf_counter() - t0) * 1000.0, 1)
                clean_err = redact_secrets(str(exc))
                stats.requests_failed += 1
                stats.failures += 1
                stats.last_latency_ms = latency_ms
                stats.last_error = clean_err
                if stats.failures >= 3:
                    stats.open_until = time.time() + 60.0
                errors.append(f"{pid}: {clean_err}")

        return {
            "ok": False,
            "status": "all_providers_failed",
            "error": "; ".join(errors) or "All configured providers failed.",
            "attemptedProviders": attempted,
        }

    def _call_ollama(
        self,
        base_url: str,
        model: str,
        system_prompt: str,
        messages: List[Dict[str, str]],
        timeout_s: float,
        *,
        on_chunk: Optional[Callable[[str], None]] = None,
        cancel_event: Optional[threading.Event] = None,
    ) -> Dict[str, Any]:
        """Call Ollama locally; use its NDJSON token stream when voice/UI streaming or cancellation is needed."""
        endpoint = f"{base_url}/api/chat"
        chat_messages = [{"role": "system", "content": system_prompt}] + [
            {
                "role": "assistant" if m.get("role") == "assistant" else "user",
                "content": str(m.get("content", "")),
            }
            for m in messages[-12:]
        ]
        use_stream = on_chunk is not None or cancel_event is not None
        req = urllib.request.Request(
            endpoint,
            data=json.dumps({
                "model": model,
                "messages": chat_messages,
                "stream": use_stream,
                "options": {"temperature": 0.1},
            }).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )

        prompt_tokens: Optional[int] = None
        completion_tokens: Optional[int] = None
        parts: List[str] = []
        if not use_stream:
            with self._opener.open(req, timeout=timeout_s) as resp:
                raw = json.loads(resp.read().decode("utf-8"))
            if raw.get("error"):
                raise RuntimeError(f"Ollama error: {raw['error']}")
            message = raw.get("message") or {}
            reply = str(message.get("content", "")).strip()
            prompt_tokens = raw.get("prompt_eval_count")
            completion_tokens = raw.get("eval_count")
        else:
            done = False
            with self._opener.open(req, timeout=timeout_s) as resp:
                for raw_line in resp:
                    if cancel_event and cancel_event.is_set():
                        return {"cancelled": True, "streamed": on_chunk is not None}
                    line = raw_line.decode("utf-8", errors="replace").strip()
                    if not line:
                        continue
                    try:
                        frame = json.loads(line)
                    except json.JSONDecodeError as exc:
                        raise RuntimeError("Local Ollama returned an invalid streaming JSON frame.") from exc
                    if not isinstance(frame, dict):
                        raise RuntimeError("Local Ollama returned an invalid streaming frame.")
                    if frame.get("error"):
                        raise RuntimeError(f"Ollama stream error: {frame['error']}")

                    message = frame.get("message") or {}
                    delta = str(message.get("content", ""))
                    if delta:
                        parts.append(delta)
                        if on_chunk:
                            on_chunk(delta)

                    if frame.get("done"):
                        done = True
                        prompt_tokens = frame.get("prompt_eval_count")
                        completion_tokens = frame.get("eval_count")
                        break

            if cancel_event and cancel_event.is_set():
                return {"cancelled": True, "streamed": on_chunk is not None}
            if not done:
                raise RuntimeError("Local Ollama stream ended before its final done frame.")
            reply = "".join(parts).strip()

        if not reply:
            raise RuntimeError("Local Ollama returned an empty assistant message.")
        total_tokens = (
            int(prompt_tokens or 0) + int(completion_tokens or 0)
            if prompt_tokens is not None or completion_tokens is not None
            else None
        )
        return {
            "reply": reply,
            "promptTokens": prompt_tokens,
            "completionTokens": completion_tokens,
            "totalTokens": total_tokens,
            "measuredByProvider": prompt_tokens is not None or completion_tokens is not None,
            "streamed": bool(use_stream and on_chunk),
        }

    def _call_gemini(
        self,
        base_url: str,
        api_key: str,
        model: str,
        system_prompt: str,
        messages: List[Dict[str, str]],
        timeout_s: float,
    ) -> Dict[str, Any]:
        endpoint = f"{base_url}/models/{urllib.parse.quote(model, safe='')}:generateContent"
        contents = []
        for m in messages[-12:]:
            role = "model" if m.get("role") == "assistant" else "user"
            contents.append({"role": role, "parts": [{"text": str(m.get("content", ""))}]})

        body = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": contents,
            "generationConfig": {"temperature": 0.6},
        }
        req = urllib.request.Request(
            endpoint,
            data=json.dumps(body).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "x-goog-api-key": api_key,
            },
            method="POST",
        )
        with self._opener.open(req, timeout=timeout_s) as resp:
            raw = json.loads(resp.read().decode("utf-8"))

        candidates = raw.get("candidates") or []
        parts = (((candidates[0] if candidates else {}).get("content") or {}).get("parts")) or []
        reply = "".join(str(p.get("text", "")) for p in parts if isinstance(p, dict)).strip()
        usage = raw.get("usageMetadata") or {}
        return {
            "reply": reply,
            "promptTokens": usage.get("promptTokenCount"),
            "completionTokens": usage.get("candidatesTokenCount"),
            "totalTokens": usage.get("totalTokenCount"),
            "measuredByProvider": bool(usage),
        }

    def _call_openai_compat(
        self,
        base_url: str,
        api_key: str,
        model: str,
        system_prompt: str,
        messages: List[Dict[str, str]],
        timeout_s: float,
        provider_id: str,
    ) -> Dict[str, Any]:
        endpoint = f"{base_url}/chat/completions"
        chat_msgs = [{"role": "system", "content": system_prompt}] + [
            {"role": "assistant" if m.get("role") == "assistant" else "user", "content": str(m.get("content", ""))}
            for m in messages[-12:]
        ]
        headers = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
        }
        if provider_id == "openrouter":
            headers["HTTP-Referer"] = "https://ayat.studio.local"
            headers["X-Title"] = "AYAT Studio"

        req = urllib.request.Request(
            endpoint,
            data=json.dumps({"model": model, "messages": chat_msgs, "temperature": 0.6}).encode("utf-8"),
            headers=headers,
            method="POST",
        )
        with self._opener.open(req, timeout=timeout_s) as resp:
            raw = json.loads(resp.read().decode("utf-8"))

        choices = raw.get("choices") or []
        msg = (choices[0] if choices else {}).get("message") or {}
        reply = str(msg.get("content", "")).strip()
        usage = raw.get("usage") or {}
        return {
            "reply": reply,
            "promptTokens": usage.get("prompt_tokens"),
            "completionTokens": usage.get("completion_tokens"),
            "totalTokens": usage.get("total_tokens"),
            "measuredByProvider": bool(usage),
        }

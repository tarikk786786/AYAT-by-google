---
name: ayat-ai-model-research
description: Configure and benchmark free-tier/local LLM routing across OpenRouter, Groq, DeepSeek, NVIDIA NIM, AIMLAPI, and Ollama.
domain: ai-models
version: 1
license: Apache-2.0
---

# ayat-ai-model-research (v1)

## Activation Criteria
llm, model router, groq, openrouter, deepseek, nvidia, ollama

## Required Context
ayat/brain/llm_router.py, src/lib/providerEngine.ts.

## Permitted Operations
- inspect circuit breaker state
- benchmark provider latency
- validate SSRF allowlist

## Forbidden Operations
- send private keys to unvalidated URLs
- log API secrets

## Expected Target Files
- `ayat_runtime/ayat/brain/llm_router.py`
- `src/screens/ProviderHubScreen.tsx`

## Execution Instructions
Prefer local-free/free-tier healthy models first, enforce HTTPS host allowlists, and preserve automatic failover without leaking tokens.

## Validation Command
`npm run test:unit && PYTHONPATH=ayat_runtime npm run test:python`

## Failure Recovery Procedure
Trip circuit breaker on HTTP 429/5xx and shift to next configured provider.

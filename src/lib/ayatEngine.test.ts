import assert from 'node:assert/strict';
import test from 'node:test';
import { PHASES_92 } from '../data/phases92.ts';
import { DEFAULT_PROVIDER_CATALOG } from '../data/registryCatalog.ts';
import { computeRms } from './audioPcm.ts';
import {
  DEFAULT_VAD_SETTINGS,
  assertActionAllowedForMode,
  mergeCanonicalEvents,
  redactSecrets,
  requiresExplicitApproval,
  selectProviderForCapability,
  setActiveConnectionContext,
  streamChatMessage,
  transitionVoiceState,
  validateSpokenLanguage,
  validateVadSettings,
} from './ayatClient.ts';
import {
  detectScriptProfile,
  RTL_ACCEPTANCE_SAMPLES,
  segmentBidiText,
} from './bidiScript.ts';
import {
  avatarModeHonestyLabel,
  COMPANION_EMOTION_IDS,
  resolveExpression,
} from './emotionExpressionEngine.ts';
import {
  buildEnvVariableReport,
  loadDynamicAppConfig,
  ProviderCircuitBreaker,
  resolveAssistantIdentity,
  resolveWakeWordPhrase,
  resolveSafeProviderBaseUrl,
  selectProviderForTask,
} from './providerEngine.ts';

test('92-phase tracker preserves exact numbering 1..92 with Phase 91 optional and Phase 92 build-time only', () => {
  assert.equal(PHASES_92.length, 92);
  PHASES_92.forEach((p, idx) => {
    assert.equal(p.phase, idx + 1, `Expected phase ${idx + 1} at index ${idx}`);
    assert.ok(p.title.length > 3);
    assert.ok(p.purpose.length > 5);
    assert.ok(p.evidence.length > 3);
    assert.ok(p.knownLimitations.length > 3);
  });
  const phase91 = PHASES_92.find((p) => p.phase === 91);
  const phase92 = PHASES_92.find((p) => p.phase === 92);
  assert.equal(phase91?.optional, true);
  assert.equal(phase92?.buildTimeOnly, true);
});

test('Spoken-language contract permits Hinglish and Urdu only', () => {
  assert.equal(validateSpokenLanguage('hinglish').valid, true);
  assert.equal(validateSpokenLanguage('Urdu').valid, true);
  assert.equal(validateSpokenLanguage('hindi').valid, false);
  assert.equal(validateSpokenLanguage('english').valid, false);
  assert.equal(validateSpokenLanguage('arabic').valid, false);
  assert.equal(validateSpokenLanguage('odia').valid, false);
});

test('Voice state machine supports true barge-in cycle and rejects invalid jumps', () => {
  const s1 = transitionVoiceState('idle', 'listening');
  assert.equal(s1.ok, true);
  const s2 = transitionVoiceState('listening', 'thinking');
  assert.equal(s2.ok, true);
  const s3 = transitionVoiceState('thinking', 'speaking');
  assert.equal(s3.ok, true);
  const s4 = transitionVoiceState('speaking', 'interrupting');
  assert.equal(s4.ok, true);
  const s5 = transitionVoiceState('interrupting', 'listening');
  assert.equal(s5.ok, true);

  const invalid = transitionVoiceState('idle', 'speaking');
  assert.equal(invalid.ok, false);
  assert.equal(invalid.state, 'idle');
});

test('Secret redaction strips synthetic provider keys and PATs from logs', () => {
  const raw = [
    'sk-00000000000000000000000000000000',
    'ghp_000000000000000000000000000000000000',
    'nvapi-00000000000000000000000000000000',
    'hf_00000000000000000000000000000000',
    'gsk_00000000000000000000000000000000',
    'vcp_00000000000000000000000000000000',
  ].join(' ');
  const cleaned = redactSecrets(raw);
  assert.equal(cleaned.includes('sk-0000'), false);
  assert.equal(cleaned.includes('ghp_'), false);
  assert.equal(cleaned.includes('nvapi-'), false);
  assert.equal(cleaned.includes('hf_'), false);
  assert.equal(cleaned.includes('gsk_'), false);
  assert.equal(cleaned.includes('vcp_'), false);
  assert.equal(cleaned.includes('[REDACTED_SECRET]'), true);
});

test('Canonical event deduplication removes duplicate eventIds and orders newest first', () => {
  const merged = mergeCanonicalEvents(
    [
      {
        eventId: 'e1',
        timestamp: '2026-12-10T09:00:00Z',
        sessionId: 's1',
        taskId: null,
        source: 'gateway',
        type: 'ping',
        schemaVersion: '1.0',
        correlationId: 'c1',
        payload: {},
      },
    ],
    [
      {
        eventId: 'e1',
        timestamp: '2026-12-10T09:00:00Z',
        sessionId: 's1',
        taskId: null,
        source: 'gateway',
        type: 'ping',
        schemaVersion: '1.0',
        correlationId: 'c1',
        payload: { updated: true },
      },
      {
        eventId: 'e2',
        timestamp: '2026-12-10T09:05:00Z',
        sessionId: 's1',
        taskId: null,
        source: 'voice_pipeline',
        type: 'vad.speech',
        schemaVersion: '1.0',
        correlationId: 'c2',
        payload: {},
      },
    ],
  );
  assert.equal(merged.length, 2);
  assert.equal(merged[0].eventId, 'e2');
  assert.equal(merged[1].eventId, 'e1');
});

test('Capability router prefers local-first free STT and activates all requested cloud providers including AIMLAPI and Sarvam', () => {
  const sttRoute = selectProviderForCapability(DEFAULT_PROVIDER_CATALOG, 'stt', {
    preferLocalFirst: true,
    optimizeCost: true,
  });
  assert.equal(sttRoute.primary?.id, 'local_faster_whisper');
  assert.ok(sttRoute.fallbacks.some((p) => p.id === 'groq'));
  assert.ok(sttRoute.fallbacks.some((p) => p.id === 'sarvam'));

  const llmRoute = selectProviderForCapability(DEFAULT_PROVIDER_CATALOG, 'llm', {
    preferLocalFirst: true,
    optimizeCost: true,
  });
  assert.equal(llmRoute.primary?.id, 'gemini');
  assert.ok(llmRoute.fallbacks.some((p) => p.id === 'openrouter'));
  assert.ok(llmRoute.fallbacks.some((p) => p.id === 'aimlapi'));
});

test('Section 10 Arabic, Urdu, Roman Urdu, and Mixed-Direction corpus renders with accurate script separation and <bdi> isolation', () => {
  assert.equal(RTL_ACCEPTANCE_SAMPLES.length, 6);

  // 1. Arabic: السلام عليكم ورحمة الله وبركاته -> Noto Naskh Arabic, rtl, lang=ar
  const arabic = detectScriptProfile(RTL_ACCEPTANCE_SAMPLES[0].text);
  assert.equal(arabic.dir, 'rtl');
  assert.equal(arabic.lang, 'ar');
  assert.equal(arabic.fontClass, 'font-arabic');

  // 2. Urdu: السلام علیکم، آپ کیسے ہیں؟ -> Noto Nastaliq Urdu, rtl, lang=ur
  const urdu = detectScriptProfile(RTL_ACCEPTANCE_SAMPLES[1].text);
  assert.equal(urdu.dir, 'rtl');
  assert.equal(urdu.lang, 'ur');
  assert.equal(urdu.fontClass, 'font-urdu');

  // 3. Roman Urdu: Assalamualaikum, aap kaise hain? -> ltr, lang=ur
  const romanUrdu = detectScriptProfile(RTL_ACCEPTANCE_SAMPLES[2].text, 'urdu');
  assert.equal(romanUrdu.dir, 'ltr');
  assert.equal(romanUrdu.lang, 'ur');

  // 4. Mixed Urdu & English: السلام علیکم، AYAT is ready to help you.
  const mixedUrdu = detectScriptProfile(RTL_ACCEPTANCE_SAMPLES[3].text);
  assert.equal(mixedUrdu.dir, 'rtl');
  assert.equal(mixedUrdu.lang, 'ur');
  assert.equal(mixedUrdu.fontClass, 'font-urdu');
  const mixedUrduSegments = segmentBidiText(RTL_ACCEPTANCE_SAMPLES[3].text, true);
  assert.ok(
    mixedUrduSegments.some((s) => s.isolateLtr && s.text.includes('AYAT is ready to help you')),
  );

  // 5. Mixed Arabic & English: مرحباً، AYAT is ready.
  const mixedArabic = detectScriptProfile(RTL_ACCEPTANCE_SAMPLES[4].text);
  assert.equal(mixedArabic.dir, 'rtl');
  assert.equal(mixedArabic.lang, 'ar');
  assert.equal(mixedArabic.fontClass, 'font-arabic');
  const mixedArabicSegments = segmentBidiText(RTL_ACCEPTANCE_SAMPLES[4].text, true);
  assert.ok(mixedArabicSegments.some((s) => s.isolateLtr && s.text.includes('AYAT is ready')));
  assert.ok(
    mixedArabicSegments.map((s) => s.text).join('') === RTL_ACCEPTANCE_SAMPLES[4].text,
    'Segmentation must preserve Arabic diacritics (tanwin) verbatim',
  );

  // 6. Long Urdu Paragraph
  const longUrdu = detectScriptProfile(RTL_ACCEPTANCE_SAMPLES[5].text);
  assert.equal(longUrdu.dir, 'rtl');
  assert.equal(longUrdu.lang, 'ur');
  assert.equal(longUrdu.fontClass, 'font-urdu');

  // ZWNJ (\u200C) and ZWJ (\u200D) preservation check
  const zwnjSample = 'مے\u200Cخانہ اور AYAT\u200DStudio';
  const zwnjJoined = segmentBidiText(zwnjSample, true)
    .map((s) => s.text)
    .join('');
  assert.equal(zwnjJoined, zwnjSample);
});

test('ProviderCircuitBreaker opens after 3 failures, transitions to half-open after cooldown, and recovers on success or reset', () => {
  // Use a controlled clock so CI scheduling cannot make a 30ms real timer expire
  // between the OPEN assertion and the next availability check.
  const realNow = Date.now;
  let clock = 1_000_000;
  Date.now = () => clock;
  try {
    const cb = new ProviderCircuitBreaker(3, 30);
    assert.equal(cb.get('groq').circuitState, 'closed');
    cb.recordFailure('groq', 'timeout 1');
    cb.recordFailure('groq', 'timeout 2');
    assert.equal(cb.isAvailable('groq'), true);
    cb.recordFailure('groq', 'timeout 3');
    assert.equal(cb.get('groq').circuitState, 'open');
    assert.equal(cb.isAvailable('groq'), false);

    // Advance deterministically beyond the cooldown -> half_open.
    clock += 31;
    assert.equal(cb.get('groq').circuitState, 'half_open');
    assert.equal(cb.isAvailable('groq'), true);

    // Success closes circuit
    cb.recordSuccess('groq', { tokens: 12 });
    assert.equal(cb.get('groq').circuitState, 'closed');
    assert.equal(cb.get('groq').estimatedTokens, 12);

    // Manual reset clears open circuit
    cb.recordFailure('deepseek', 'err 1');
    cb.recordFailure('deepseek', 'err 2');
    cb.recordFailure('deepseek', 'err 3');
    assert.equal(cb.get('deepseek').circuitState, 'open');
    cb.reset('deepseek');
    assert.equal(cb.get('deepseek').circuitState, 'closed');
  } finally {
    Date.now = realNow;
  }
});

test('Task-based provider router supports manual override, default preservation, and skips open circuits', () => {
  const configured = DEFAULT_PROVIDER_CATALOG.map((p) => ({
    ...p,
    configuredInEnv: true,
    enabled: true,
  }));

  const codingRoute = selectProviderForTask(configured, 'coding', {
    circuitStates: { deepseek: 'open' },
  });
  assert.notEqual(codingRoute.primary?.id, 'deepseek', 'Open-circuit DeepSeek must be bypassed');
  assert.equal(codingRoute.primary?.id, 'openrouter');

  const overrideRoute = selectProviderForTask(configured, 'fast_conversation', {
    manualProviderId: 'nvidia_nim',
  });
  assert.equal(overrideRoute.primary?.id, 'nvidia_nim');

  const defaultRoute = selectProviderForTask(configured, 'fast_conversation', {
    defaultLlmProvider: 'openrouter',
    preserveDefault: true,
  });
  assert.equal(defaultRoute.primary?.id, 'openrouter');
});

test('resolveSafeProviderBaseUrl enforces HTTPS official host allowlist and blocks SSRF overrides', () => {
  const valid = resolveSafeProviderBaseUrl('openrouter', 'https://openrouter.ai/api/v1/');
  assert.equal(valid.valid, true);
  assert.equal(valid.url, 'https://openrouter.ai/api/v1');

  const httpRejected = resolveSafeProviderBaseUrl('groq', 'http://api.groq.com/openai/v1');
  assert.equal(httpRejected.valid, false);

  const ssrfRejected = resolveSafeProviderBaseUrl('deepseek', 'https://169.254.169.254/latest/meta-data');
  assert.equal(ssrfRejected.valid, false);
  assert.equal(ssrfRejected.url, 'https://api.deepseek.com/v1');
});

test('Dynamic app config and 24-variable accountability matrix hydrate cleanly without leaking secrets', () => {
  const fakeEnv = {
    ASSISTANT_NAME: 'AYAT',
    OWNER_NAME: 'Tarik',
    DEFAULT_LLM_PROVIDER: 'openrouter',
    DEFAULT_LLM_MODEL: 'google/gemini-2.0-flash-exp:free',
    DEFAULT_TTS_PROVIDER: 'edge_tts',
    DEFAULT_LANGUAGE_MODE: 'urdu',
    WAKE_WORD_ENABLED: 'true',
    WAKE_WORD_PHRASE: 'Hey Ayat',
    OPENROUTER_API_KEY: 'sk-or-v1-synthetic-secret-value-never-leak',
  };
  const cfg = loadDynamicAppConfig(fakeEnv);
  assert.equal(loadDynamicAppConfig({}).defaultTtsProvider, 'piper_local');
  assert.equal(cfg.assistantName, 'AYAT');
  assert.equal(resolveAssistantIdentity('DAZY'), 'AYAT');
  assert.equal(resolveWakeWordPhrase('Hey Dazy'), 'Hey Ayat');
  assert.equal(cfg.ownerName, 'Tarik');
  assert.equal(cfg.defaultLanguageMode, 'urdu');
  assert.equal(cfg.wakeWordEnabled, true);

  const report = buildEnvVariableReport(fakeEnv, cfg);
  assert.equal(report.length, 24);
  const serialized = JSON.stringify(report);
  assert.equal(serialized.includes('sk-or-v1-synthetic-secret-value-never-leak'), false);
});

test('Consequential actions enforce explicit approval gate', () => {
  assert.equal(requiresExplicitApproval('send_email'), true);
  assert.equal(requiresExplicitApproval('send_message'), true);
  assert.equal(requiresExplicitApproval('delete_data'), true);
  assert.equal(requiresExplicitApproval('desktop_control'), true);
  assert.equal(requiresExplicitApproval('read_status'), false);
});

test('Default Silero VAD settings match AYAT spec defaults and pass validation', () => {
  assert.equal(DEFAULT_VAD_SETTINGS.threshold, 0.5);
  assert.equal(DEFAULT_VAD_SETTINGS.minSpeechMs, 250);
  assert.equal(DEFAULT_VAD_SETTINGS.minSilenceMs, 700);
  assert.equal(DEFAULT_VAD_SETTINGS.maxSpeechS, 30.0);
  assert.equal(validateVadSettings(DEFAULT_VAD_SETTINGS).valid, true);
});

test('Audio RMS helper computes bounded 0..1 level', () => {
  const silence = new Float32Array([0, 0, 0, 0]);
  const loud = new Float32Array([0.5, -0.5, 0.5, -0.5]);
  assert.equal(computeRms(silence), 0);
  assert.ok(computeRms(loud) > 0.4 && computeRms(loud) <= 1);
});

test('Registry catalog loads cleanly with zero sample/mock studio artifacts and memory-only auth URLs', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const {
    getAuthenticatedSseUrl,
    getAuthenticatedWsUrl,
    getOwnerSessionToken,
    setOwnerSessionToken,
  } = await import('./ayatClient.ts');

  assert.equal(fs.existsSync(path.resolve(process.cwd(), 'src/data/sampleStudioData.ts')), false);
  assert.ok(DEFAULT_PROVIDER_CATALOG.length >= 10);

  setOwnerSessionToken('test-owner-token-123');
  assert.equal(getOwnerSessionToken(), 'test-owner-token-123');
  // Tokens must never travel in URLs (logs/history leak). Auth rides the
  // Authorization header on fetch-based SSE; WS upgrade is refused when
  // the vault is active and the Studio falls back to fetch SSE.
  assert.ok(!getAuthenticatedSseUrl('/api/gateway/events').includes('test-owner-token-123'));
  assert.ok(!getAuthenticatedWsUrl('/api/gateway/ws').includes('test-owner-token-123'));
  setOwnerSessionToken(null);
  assert.equal(getOwnerSessionToken(), null);
});

test('Control Plane policy metadata, budget percentage clamping, and high-impact classification stay consistent', async () => {
  const {
    AUTONOMY_MODE_DETAILS,
    computeBudgetUsagePercent,
    getAutonomyModeMeta,
    isHighImpactAction,
    summarizePolicyDecision,
  } = await import('./controlPlanePolicy.ts');

  assert.equal(Object.keys(AUTONOMY_MODE_DETAILS).length, 4);
  assert.equal(getAutonomyModeMeta('unknown').id, 'supervised');
  assert.equal(getAutonomyModeMeta('autonomous').requiresApprovalForHighImpact, true);

  assert.equal(computeBudgetUsagePercent(0, 100), 0);
  assert.equal(computeBudgetUsagePercent(25, 0), 0);
  assert.equal(computeBudgetUsagePercent(150, 100), 100);
  assert.equal(computeBudgetUsagePercent(60, 120), 50);

  assert.equal(isHighImpactAction('delete_data'), true);
  assert.equal(isHighImpactAction('custom_tool', 'irreversible'), true);
  assert.equal(isHighImpactAction('system.health', 'read_only'), false);

  assert.ok(summarizePolicyDecision('deny').toLowerCase().includes('blocked'));
});

test('Emotion expression engine maps known moods, persona states, and unknown IDs safely', () => {
  assert.equal(COMPANION_EMOTION_IDS.length, 20);
  const caring = resolveExpression('caring');
  assert.equal(caring.emotionId, 'caring');
  assert.equal(caring.smile, true);
  assert.equal(caring.unmapped, false);

  const thinking = resolveExpression('thinking');
  assert.equal(thinking.emotionId, 'thinking');
  assert.equal(thinking.unmapped, false);

  const unknown = resolveExpression('sentient-overlord');
  assert.equal(unknown.emotionId, 'neutral');
  assert.equal(unknown.unmapped, true);

  assert.equal(avatarModeHonestyLabel('portrait'), '2D portrait / expression preview');
  assert.equal(avatarModeHonestyLabel('rigged').includes('not present'), true);
});

test('Connection mode routing blocks preview and unconfigured paired_remote actions', () => {
  assert.equal(assertActionAllowedForMode({ mode: 'preview', pairedUrl: '' }).ok, false);
  assert.equal(assertActionAllowedForMode({ mode: 'paired_remote', pairedUrl: '' }).ok, false);
  assert.equal(
    assertActionAllowedForMode({ mode: 'paired_remote', pairedUrl: 'https://ayat.example.ts.net' }).ok,
    true,
  );
  assert.equal(assertActionAllowedForMode({ mode: 'local', pairedUrl: '' }).ok, true);
});

test('streamChatMessage preserves partial text on premature close and separates cancellation', async () => {
  const originalFetch = globalThis.fetch;
  setActiveConnectionContext({ mode: 'local', status: 'connected' });
  try {
    globalThis.fetch = (async () => {
      const encoder = new TextEncoder();
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode('event: delta\ndata: {"text":"Assalamu ","providerId":"gemini","model":"gemini-2.5-flash"}\n\n'));
          controller.close();
        },
      });
      return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
    }) as typeof fetch;

    let partial = '';
    let interruptedReason = '';
    await streamChatMessage(
      { message: 'hi', language: 'hinglish' },
      {
        onDelta: (d) => {
          partial += d.text;
        },
        onInterrupted: (r) => {
          interruptedReason = r;
        },
      },
    );
    assert.equal(partial, 'Assalamu ');
    assert.equal(interruptedReason.includes('closed before completion'), true);

    const ac = new AbortController();
    globalThis.fetch = ((_url: unknown, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      })) as typeof fetch;

    let cancelled = false;
    const pending = streamChatMessage(
      { message: 'hi', language: 'hinglish' },
      {
        onCancelled: () => {
          cancelled = true;
        },
      },
      ac.signal,
    );
    ac.abort();
    await pending;
    assert.equal(cancelled, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});




test('chat streams report exactly one terminal outcome and preserve streamed text', async (t) => {
  const scenarios = [
    {
      name: 'partial stream closes',
      ending: '',
      expected: ['delta:partial', 'error:Connection closed before the reply was complete.'],
    },
    {
      name: 'terminal reply uses CRLF framing',
      ending: 'event: done\r\ndata: {"assistantMessage":{"content":"complete"}}\r\n\r\n',
      expected: ['delta:partial', 'done:complete'],
    },
    {
      name: 'server sends a terminal error',
      ending: 'event: error\ndata: {"error":"runtime unavailable"}\n\n',
      expected: ['delta:partial', 'error:runtime unavailable'],
    },
  ];
  for (const { name, ending, expected } of scenarios) {
    await t.test(name, async (subtest) => {
      subtest.mock.method(globalThis, 'fetch', async () =>
        new Response('event: delta\ndata: {"text":"partial"}\n\n' + ending),
      );
      const events: string[] = [];
      await streamChatMessage({ message: 'hello', language: 'hinglish' }, {
        onDelta: ({ text }) => events.push('delta:' + text),
        onDone: ({ assistantMessage }) => events.push('done:' + assistantMessage.content),
        onError: (message) => events.push('error:' + message),
        onCancelled: () => events.push('cancelled'),
      });
      assert.deepEqual(events, expected);
    });
  }
});

test('Markdown memory export preserves Unicode and renders stored content as literal text', async () => {
  const { formatMemoryMarkdown } = await import('./memoryMarkdown.ts');
  const exported = formatMemoryMarkdown([{ category: 'project', summary: 'آیت\r\n## embedded\n<img src=x>' }]);
  assert.match(exported, /    summary: آیت\n    ## embedded\n    <img src=x>/);
  assert.doesNotMatch(exported, /^## embedded/m);
  assert.match(formatMemoryMarkdown([]), /No memory records/);
});

test('desktop layout accepts actual screens and defaults invalid preferences', async () => {
  const { parseDesktopLayout } = await import('../components/hud/desktopLayout.ts');
  assert.deepEqual(parseDesktopLayout({
    startScreen: 'backup-recovery',
    navigationSide: 'left',
    showEngineStatus: false,
  }), { startScreen: 'backup-recovery', navigationSide: 'left', showEngineStatus: false });
  assert.deepEqual(parseDesktopLayout({
    startScreen: 'missing-screen',
    navigationSide: 'bottom',
    showEngineStatus: 'false',
  }), { startScreen: 'command-center', navigationSide: 'right', showEngineStatus: true });
});

test('AYAT desktop routes Chat and Talk launch modes without replacing the saved default', async () => {
  const { resolveDesktopStartScreen } = await import('../components/hud/desktopLayout.ts');
  assert.equal(resolveDesktopStartScreen('?ayatMode=chat', 'memory-center'), 'conversation');
  assert.equal(resolveDesktopStartScreen('?ayatMode=talk', 'memory-center'), 'command-center');
  assert.equal(resolveDesktopStartScreen('?ayatMode=unknown', 'memory-center'), 'memory-center');
  assert.equal(resolveDesktopStartScreen('', 'memory-center'), 'memory-center');
});

test('local camera scene analysis distinguishes motion from a global lighting change', async () => {
  const { measureCameraFrame } = await import('./cameraAwareness.ts');
  const dim = new Uint8ClampedArray(400).fill(20);
  const evenlyLit = new Uint8ClampedArray(400).fill(100);
  const changed = evenlyLit.slice();
  changed.fill(185, 0, 100);
  assert.deepEqual(measureCameraFrame(dim), { lighting: 'Low light', motion: undefined });
  assert.equal(measureCameraFrame(evenlyLit, dim).motion, 'Scene steady');
  assert.equal(measureCameraFrame(changed, evenlyLit).motion, 'Scene change detected');
});

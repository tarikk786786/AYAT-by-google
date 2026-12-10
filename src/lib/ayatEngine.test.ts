import assert from 'node:assert/strict';
import test from 'node:test';
import { PHASES_92 } from '../data/phases92.ts';
import { DEFAULT_PROVIDER_CATALOG } from '../data/sampleStudioData.ts';
import { computeRms } from './audioPcm.ts';
import {
  DEFAULT_VAD_SETTINGS,
  mergeCanonicalEvents,
  redactSecrets,
  requiresExplicitApproval,
  selectProviderForCapability,
  transitionVoiceState,
  validateSpokenLanguage,
  validateVadSettings,
} from './ayatClient.ts';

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

test('Spoken-language contract strictly permits only Hinglish and Urdu', () => {
  assert.equal(validateSpokenLanguage('hinglish').valid, true);
  assert.equal(validateSpokenLanguage('Urdu').valid, true);
  assert.equal(validateSpokenLanguage('hindi').valid, false);
  assert.equal(validateSpokenLanguage('odia').valid, false);
  assert.equal(validateSpokenLanguage('english').valid, false);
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
  ].join(' ');
  const cleaned = redactSecrets(raw);
  assert.equal(cleaned.includes('sk-0000'), false);
  assert.equal(cleaned.includes('ghp_'), false);
  assert.equal(cleaned.includes('nvapi-'), false);
  assert.equal(cleaned.includes('hf_'), false);
  assert.equal(cleaned.includes('gsk_'), false);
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

test('Capability router prefers local-first free STT and skips deferred overlapping aggregators', () => {
  const sttRoute = selectProviderForCapability(DEFAULT_PROVIDER_CATALOG, 'stt', {
    preferLocalFirst: true,
    optimizeCost: true,
  });
  assert.equal(sttRoute.primary?.id, 'local_faster_whisper');
  assert.ok(sttRoute.fallbacks.some((p) => p.id === 'groq'));

  const llmRoute = selectProviderForCapability(DEFAULT_PROVIDER_CATALOG, 'llm', {
    preferLocalFirst: true,
    optimizeCost: true,
  });
  assert.equal(llmRoute.primary?.id, 'gemini');
  assert.equal(
    llmRoute.fallbacks.some((p) => p.id === 'aimlapi'),
    false,
    'Deferred AIML API should not enter primary LLM failover chain',
  );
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

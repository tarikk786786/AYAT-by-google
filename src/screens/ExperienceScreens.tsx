import { Cpu, Heart, Info, Monitor, ShieldCheck, Sparkles, Tv } from 'lucide-react';
import { useState, lazy, Suspense } from 'react';
import {
  Button,
  EmptyState,
  Panel,
  PanelHeader,
  SelectInput,
  StatusToneText,
  TextInput,
} from '../components/ui/Primitives.tsx';
import { VxeOrb } from '../components/VxeOrb.tsx';
import { CompanionPortrait } from '../components/CompanionPortrait.tsx';
import type { CompanionProfilePreset, CompanionStateData } from '../lib/ayatClient.ts';
import type {
  AppearanceConfig,
  ComputerDiagnosticsPayload,
  PersonaConfig,
  SpokenLanguage,
  SystemHealthPayload,
  SystemMetricsSnapshot,
  VoiceState,
} from '../types/ayat.ts';

// --- Lazy heavy-dep wrappers (three.js deferred from startup bundle) ---
const VxeCore3DLazy = lazy(() =>
  import('../components/VxeCore3D.tsx').then((m) => ({ default: m.VxeCore3D })),
);

const DEFAULT_20_EMOTIONS = [
  'happy',
  'excited',
  'affectionate',
  'caring',
  'curious',
  'playful',
  'shy',
  'empathetic',
  'concerned',
  'comforting',
  'calm',
  'focused',
  'thoughtful',
  'proud',
  'disappointed',
  'apologetic',
  'surprised',
  'romantic',
  'reassuring',
  'neutral',
] as const;

export function CompanionAvatarScreen({
  persona,
  onChangePersona,
  voiceState,
  audioLevel,
  appearance,
  companionMeta,
  companionProfiles = [],
  emotions = [...DEFAULT_20_EMOTIONS],
  onSelectProfile,
  onSelectMood,
  onUpdateTraits,
  onTriggerGreeting,
  greetingResult,
  syncStatus,
}: {
  persona: PersonaConfig;
  onChangePersona: (next: PersonaConfig) => void;
  voiceState: VoiceState;
  audioLevel: number;
  appearance: AppearanceConfig;
  companionMeta?: Partial<CompanionStateData> | null;
  companionProfiles?: CompanionProfilePreset[];
  emotions?: string[];
  onSelectProfile?: (profileId: string) => void;
  onSelectMood?: (mood: string) => void;
  onUpdateTraits?: (patch: Record<string, unknown>) => void;
  onTriggerGreeting?: (language: SpokenLanguage, force?: boolean) => Promise<void>;
  greetingResult?: {
    ok: boolean;
    suppressed?: boolean;
    reason?: string;
    slot?: string;
    language?: string;
    greeting?: string;
  } | null;
  syncStatus?: { ok: boolean; text: string } | null;
}) {
  const [greetingLang, setGreetingLang] = useState<SpokenLanguage>('hinglish');
  const [greetingLoading, setGreetingLoading] = useState(false);
  const [companionVisual, setCompanionVisual] = useState<'portrait' | 'orb' | 'core3d'>('portrait');
  const activeMood = companionMeta?.mood ?? persona.expressionState;
  const activeProfileId = companionMeta?.profileId ?? 'caring_companion';
  const moodList = emotions.length > 0 ? emotions : [...DEFAULT_20_EMOTIONS];

  const handleGreeting = async (force: boolean) => {
    if (!onTriggerGreeting) return;
    setGreetingLoading(true);
    try {
      await onTriggerGreeting(greetingLang, force);
    } finally {
      setGreetingLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-5 space-y-5">
        <Panel className="p-5 flex flex-col items-center justify-between gap-4">
          <div className="w-full flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-100">{persona.assistantName} Companion Core</span>
            <StatusToneText tone="info">{activeMood}</StatusToneText>
          </div>

          <div className="flex w-full flex-wrap justify-center gap-1.5" role="group" aria-label="Companion visual mode">
            <Button size="sm" variant={companionVisual === 'portrait' ? 'secondary' : 'outline'} onClick={() => setCompanionVisual('portrait')}>2D portrait preview</Button>
            <Button size="sm" variant={companionVisual === 'orb' ? 'secondary' : 'outline'} onClick={() => setCompanionVisual('orb')}>VXE 2D core</Button>
            <Button size="sm" variant={companionVisual === 'core3d' ? 'secondary' : 'outline'} onClick={() => setCompanionVisual('core3d')}>VXE 3D core</Button>
          </div>
          <div className="flex min-h-[285px] w-full items-center justify-center overflow-hidden rounded-2xl border border-white/[0.06] bg-[radial-gradient(ellipse_at_center,rgba(16,59,54,0.24),rgba(14,19,21,0.96)_68%)] px-2 py-3">
            {companionVisual === 'portrait' ? (
              <CompanionPortrait name={persona.assistantName} mood={activeMood} voiceState={voiceState} audioLevel={audioLevel} reducedMotion={appearance.reducedMotion} />
            ) : companionVisual === 'core3d' ? (
              <Suspense fallback={<VxeOrb voiceState={voiceState} audioLevel={audioLevel} appearance={appearance} companionMood={activeMood} size={235} />}>
                <VxeCore3DLazy voiceState={voiceState} audioLevel={audioLevel} appearance={appearance} companionMood={activeMood} height={270} />
              </Suspense>
            ) : (
              <VxeOrb voiceState={voiceState} audioLevel={audioLevel} appearance={appearance} companionMood={activeMood} size={235} />
            )}
          </div>

          <div className="w-full grid grid-cols-2 gap-2 text-[11px] font-mono">
            <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] px-3 py-2">
              <div className="text-slate-500">Profile / Activity</div>
              <div className="text-slate-200 truncate">
                {activeProfileId.replace(/_/g, ' ')} · {companionMeta?.activeActivity ?? 'ready'}
              </div>
            </div>
            <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] px-3 py-2">
              <div className="text-slate-500">Voice Style / Speed</div>
              <div className="text-slate-200 truncate">
                {companionMeta?.voiceStyle ?? 'natural'} · {companionMeta?.speakingSpeed ?? 1.0}x
              </div>
            </div>
            <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] px-3 py-2">
              <div className="text-slate-500">Last Social Intent</div>
              <div className="text-gold-champagne truncate">{companionMeta?.lastSocialIntent ?? 'neutral'}</div>
            </div>
            <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] px-3 py-2">
              <div className="text-slate-500">Quiet Hours</div>
              <div className="text-slate-200 truncate">
                {companionMeta?.quietHoursStart ?? '23:00'} – {companionMeta?.quietHoursEnd ?? '07:00'}
              </div>
            </div>
          </div>

          <div className="w-full rounded-lg bg-[#0E1315] border border-gold-champagne/25 p-3 text-xs text-slate-300 flex items-start gap-2">
            <Info className="h-4 w-4 text-gold-champagne shrink-0 mt-0.5" />
            <span>
              <strong>Transparent AI Identity Notice:</strong> AYAT is a personal AI companion and
              operating environment with SQLite-persisted profiles, 20 emotions, and proactive check-in
              rules via <code className="text-gold-champagne">PATCH /api/companion</code>.
            </span>
          </div>
        </Panel>

        <Panel>
          <PanelHeader
            title={
              <span className="inline-flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-gold-champagne" />
                <span>Hinglish &amp; Urdu Proactive Greeting Engine</span>
              </span>
            }
            subtitle="Respects 23:00–07:00 quiet hours and 3h same-slot cooldown unless forced for preview."
          />
          <div className="p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex-1 min-w-[140px]">
                <SelectInput
                  value={greetingLang}
                  onChange={(e) => setGreetingLang(e.target.value as SpokenLanguage)}
                >
                  <option value="hinglish">Hinglish (Code-Switched)</option>
                  <option value="urdu">Urdu (Roman + Urdu)</option>
                </SelectInput>
              </div>
              <Button
                size="sm"
                variant="secondary"
                disabled={greetingLoading || !onTriggerGreeting}
                onClick={() => void handleGreeting(false)}
              >
                Check-In Greeting
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={greetingLoading || !onTriggerGreeting}
                onClick={() => void handleGreeting(true)}
              >
                Force Preview
              </Button>
            </div>
            {greetingResult && (
              <div
                className={`rounded-lg border p-3 ${
                  greetingResult.suppressed
                    ? 'bg-amber-500/10 border-amber-500/25 text-amber-200'
                    : 'bg-[#0E1315] border-gold-champagne/30 text-ivory-warm'
                }`}
              >
                {greetingResult.suppressed ? (
                  <span>
                    Suppressed ({greetingResult.reason ?? 'cooldown_active'} · slot{' '}
                    {greetingResult.slot ?? '--'})
                  </span>
                ) : (
                  <div className="space-y-1">
                    <div className="font-mono text-[10px] uppercase text-gold-champagne">
                      {greetingResult.language} · {greetingResult.slot}
                    </div>
                    <p className="leading-relaxed">{greetingResult.greeting}</p>
                  </div>
                )}
              </div>
            )}
          </div>
        </Panel>
      </div>

      <Panel className="lg:col-span-7">
        <PanelHeader
          title="Companion Personality Profiles, 20 Emotions & Traits"
          subtitle="Persisted directly in Python SQLite companion_state table"
        />
        <div className="p-5 space-y-5">
          {syncStatus && (
            <div
              className={`rounded-lg border px-3 py-2 text-xs font-mono ${
                syncStatus.ok
                  ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200'
                  : 'bg-amber-500/10 border-amber-500/25 text-amber-200'
              }`}
            >
              {syncStatus.text}
            </div>
          )}

          {companionProfiles.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <Heart className="h-3.5 w-3.5 text-gold-champagne" />
                <span>6 Companion Personality Presets</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {companionProfiles.map((prof) => {
                  const selected = activeProfileId === prof.id;
                  return (
                    <button
                      key={prof.id}
                      type="button"
                      onClick={() => onSelectProfile?.(prof.id)}
                      className={`rounded-lg border p-2.5 text-start transition-colors cursor-pointer ${
                        selected
                          ? 'bg-emerald-deep/65 border-gold-champagne/50 text-ivory-warm'
                          : 'bg-[#0E1315] border-white/[0.08] text-slate-300 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-medium">
                        <span className="truncate">{prof.label}</span>
                        <span className="font-mono text-[10px] text-gold-champagne shrink-0">{prof.mood}</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">{prof.description}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <label className="space-y-1 block">
              <span className="text-slate-400">Assistant Display Name</span>
              <TextInput
                value={persona.assistantName}
                onChange={(e) => onChangePersona({ ...persona, assistantName: e.target.value })}
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-slate-400">Owner Call-Name</span>
              <TextInput
                value={persona.ownerName}
                onChange={(e) => onChangePersona({ ...persona, ownerName: e.target.value })}
              />
            </label>
          </div>

          <div className="space-y-3 text-xs">
            {(
              [
                ['warmth', 'Warmth & Empathy'],
                ['playfulness', 'Humor / Playfulness'],
                ['affection', 'Affection & Care'],
                ['formality', 'Formality'],
                ['verbosity', 'Response Verbosity'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="block space-y-1">
                <div className="flex justify-between text-slate-300">
                  <span>{label}</span>
                  <span className="font-mono text-gold-champagne tabular-nums">{persona[key]}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={persona[key]}
                  onChange={(e) => onChangePersona({ ...persona, [key]: Number(e.target.value) })}
                  className="w-full accent-gold-champagne"
                />
              </label>
            ))}

            <label className="block space-y-1">
              <div className="flex justify-between text-slate-300">
                <span>Emotional Sensibility</span>
                <span className="font-mono text-gold-champagne tabular-nums">
                  {companionMeta?.sensibility ?? 74}%
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                value={companionMeta?.sensibility ?? 74}
                onChange={(e) => onUpdateTraits?.({ sensibility: Number(e.target.value) })}
                className="w-full accent-gold-champagne"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1 block">
              <span className="text-slate-400">Quiet Hours Start (24h)</span>
              <TextInput
                value={companionMeta?.quietHoursStart ?? '23:00'}
                onChange={(e) => onUpdateTraits?.({ quietHoursStart: e.target.value })}
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-slate-400">Quiet Hours End (24h)</span>
              <TextInput
                value={companionMeta?.quietHoursEnd ?? '07:00'}
                onChange={(e) => onUpdateTraits?.({ quietHoursEnd: e.target.value })}
              />
            </label>
          </div>

          <div className="space-y-2 pt-1">
            <div className="text-xs font-semibold text-slate-300">
              20 Emotional Expressions ({moodList.length} live states)
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {moodList.map((expr) => (
                <Button
                  key={expr}
                  size="sm"
                  variant={activeMood === expr ? 'primary' : 'outline'}
                  onClick={() => {
                    if (onSelectMood) {
                      onSelectMood(expr);
                    } else {
                      onChangePersona({
                        ...persona,
                        expressionState: expr as PersonaConfig['expressionState'],
                      });
                    }
                  }}
                  className="capitalize"
                >
                  {expr}
                </Button>
              ))}
            </div>
          </div>
        </div>
      </Panel>
    </div>
  );
}

export function AppearanceStudioScreen({
  appearance,
  onChangeAppearance,
  voiceState,
  audioLevel = 0,
  companionMood,
}: {
  appearance: AppearanceConfig;
  onChangeAppearance: (next: AppearanceConfig) => void;
  voiceState: VoiceState;
  audioLevel?: number;
  companionMood?: string;
}) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <Panel className="lg:col-span-5 p-5 flex flex-col items-center justify-center gap-3">
        {appearance.orbLayout === 'core_3d' ? (
          <Suspense fallback={<VxeOrb voiceState={voiceState} audioLevel={audioLevel} appearance={appearance} companionMood={companionMood} size={220} />}>
            <VxeCore3DLazy
              voiceState={voiceState}
              audioLevel={audioLevel}
              appearance={appearance}
              companionMood={companionMood}
              height={225}
            />
          </Suspense>
        ) : (
          <VxeOrb
            voiceState={voiceState}
            audioLevel={audioLevel}
            appearance={appearance}
            companionMood={companionMood}
            size={220}
          />
        )}
        <p className="text-xs text-slate-400 text-center">
          Visual preferences persist locally in browser storage without altering AYAT personal memory.
        </p>
      </Panel>

      <Panel className="lg:col-span-7">
        <PanelHeader title="Dark-First Visual Appearance Studio" />
        <div className="p-5 space-y-5 text-xs">
          <div className="space-y-2">
            <div className="text-slate-400">Primary Accent Hue</div>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ['gold', 'Champagne Gold'],
                  ['emerald', 'Deep Emerald'],
                  ['ivory', 'Ivory Warm'],
                  ['cyan', 'Cyan (preset)'],
                ] as [AppearanceConfig['accent'], string][]
              ).map(([acc, label]) => (
                <Button
                  key={acc}
                  size="sm"
                  variant={appearance.accent === acc ? 'primary' : 'outline'}
                  onClick={() => onChangeAppearance({ ...appearance, accent: acc })}
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-slate-400">VXE Orb Presentation Layout</div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {(
                [
                  ['core_3d', '3D WebGL Core'],
                  ['command_hud', 'Command HUD'],
                  ['compact_orb', 'Compact Orb'],
                  ['avatar_core', 'Avatar Core'],
                  ['minimal', 'Minimal'],
                ] as const
              ).map(([val, label]) => (
                <Button
                  key={val}
                  size="sm"
                  variant={appearance.orbLayout === val ? 'primary' : 'outline'}
                  onClick={() => onChangeAppearance({ ...appearance, orbLayout: val })}
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-slate-400">Restrained Glow Intensity</div>
            <div className="flex gap-2">
              {(['low', 'balanced', 'high'] as AppearanceConfig['glowIntensity'][]).map((glow) => (
                <Button
                  key={glow}
                  size="sm"
                  variant={appearance.glowIntensity === glow ? 'primary' : 'outline'}
                  onClick={() => onChangeAppearance({ ...appearance, glowIntensity: glow })}
                  className="capitalize"
                >
                  {glow}
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-slate-400">UI Layout Direction (Arabic / Urdu RTL Support)</div>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ['ltr', 'LTR (English / Hinglish)'],
                  ['rtl', 'RTL (Arabic / Urdu Shell)'],
                  ['auto', 'Auto (Per-Message BiDi)'],
                ] as const
              ).map(([dirVal, label]) => (
                <Button
                  key={dirVal}
                  size="sm"
                  variant={appearance.uiDirection === dirVal ? 'primary' : 'outline'}
                  onClick={() => onChangeAppearance({ ...appearance, uiDirection: dirVal })}
                >
                  {label}
                </Button>
              ))}
            </div>
            <p className="text-[11px] text-slate-500">
              Written Arabic uses Noto Naskh Arabic and written Urdu uses Noto Nastaliq Urdu
              regardless of shell direction. Spoken AYAT output stays locked to Hinglish &amp; Urdu.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <label className="flex items-center justify-between rounded-lg bg-[#0E1315] border border-white/[0.08] p-3 cursor-pointer">
              <span className="text-slate-200">Particles</span>
              <input
                type="checkbox"
                checked={appearance.particlesEnabled}
                onChange={(e) =>
                  onChangeAppearance({ ...appearance, particlesEnabled: e.target.checked })
                }
                className="accent-gold-champagne"
              />
            </label>

            <label className="flex items-center justify-between rounded-lg bg-[#0E1315] border border-white/[0.08] p-3 cursor-pointer">
              <span className="text-slate-200">Audio Reactive</span>
              <input
                type="checkbox"
                checked={appearance.audioReactive}
                onChange={(e) =>
                  onChangeAppearance({ ...appearance, audioReactive: e.target.checked })
                }
                className="accent-gold-champagne"
              />
            </label>

            <label className="flex items-center justify-between rounded-lg bg-[#0E1315] border border-white/[0.08] p-3 cursor-pointer">
              <span className="text-slate-200">Reduced Motion</span>
              <input
                type="checkbox"
                checked={appearance.reducedMotion}
                onChange={(e) =>
                  onChangeAppearance({ ...appearance, reducedMotion: e.target.checked })
                }
                className="accent-gold-champagne"
              />
            </label>

            <label className="flex items-center justify-between rounded-lg bg-[#0E1315] border border-white/[0.08] p-3 cursor-pointer">
              <span className="text-slate-200">
                Low-Power Mode
                <span className="block text-[11px] text-slate-400">
                  Slower status polls (60s); polling pauses while this tab is hidden.
                </span>
              </span>
              <input
                type="checkbox"
                checked={Boolean(appearance.lowPowerMode)}
                onChange={(e) =>
                  onChangeAppearance({ ...appearance, lowPowerMode: e.target.checked })
                }
                className="accent-gold-champagne"
              />
            </label>
          </div>
        </div>
      </Panel>
    </div>
  );
}

export function HardwareSystemScreen({
  systemMetrics,
  systemHealth,
}: {
  systemMetrics: SystemMetricsSnapshot | null;
  systemHealth: SystemHealthPayload | null;
}) {
  const [selectedProfile, setSelectedProfile] = useState<'Lite' | 'Standard' | 'High'>('Standard');

  const profileSpecs: Record<
    'Lite' | 'Standard' | 'High',
    { ram: string; voice: string; llm: string; visual: string }
  > = {
    Lite: {
      ram: '4–8 GB RAM · CPU Only (No Ollama required)',
      voice: 'Silero VAD + Piper Urdu ONNX + Groq Whisper burst',
      llm: 'Cloud API Router (Gemini / Groq / OpenRouter)',
      visual: 'Minimal VXE orb · Low glow · Reduced animations',
    },
    Standard: {
      ram: '8–16 GB RAM · Laptop Integrated/Mobile GPU (No Ollama required)',
      voice: 'Silero VAD + faster-whisper small-int8 + Piper/Edge TTS',
      llm: 'Hybrid Capability Router + Optional Local Embeddings',
      visual: 'Command HUD VXE orb · Audio-reactive · 60fps paused off-tab',
    },
    High: {
      ram: '32 GB+ RAM · Dedicated 8GB+ VRAM GPU',
      voice: 'Silero VAD + faster-whisper medium + Piper/VEXYL local',
      llm: 'Optional local models + full multi-provider failover',
      visual: 'Avatar Core + Telemetry Rings + Multi-Display Cinema Mode',
    },
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl bg-[#141A1D] border border-emerald-deep/80 p-4 flex items-start gap-3 text-xs">
        <ShieldCheck className="h-4 w-4 text-emerald-300 shrink-0 mt-0.5" />
        <div>
          <strong className="text-emerald-200">No-Ollama Launch Guarantee (Phase 76):</strong> AYAT
          runs cleanly across Lite, Standard, and High hardware profiles without forcing Ollama or
          heavy local GPU models.
        </div>
      </div>

      {/* Adaptive Capability Matrix */}
      <Panel>
        <PanelHeader
          title="Adaptive Hardware Capability Profiles"
          action={
            <div className="flex gap-1.5">
              {(['Lite', 'Standard', 'High'] as const).map((tier) => (
                <Button
                  key={tier}
                  size="sm"
                  variant={selectedProfile === tier ? 'primary' : 'outline'}
                  onClick={() => setSelectedProfile(tier)}
                >
                  {tier}
                </Button>
              ))}
            </div>
          }
        />
        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
            <div className="text-slate-500 font-mono text-[10px] uppercase">Target Machine</div>
            <div className="text-slate-200 mt-1">{profileSpecs[selectedProfile].ram}</div>
          </div>
          <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
            <div className="text-slate-500 font-mono text-[10px] uppercase">Voice Stack</div>
            <div className="text-slate-200 mt-1">{profileSpecs[selectedProfile].voice}</div>
          </div>
          <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
            <div className="text-slate-500 font-mono text-[10px] uppercase">LLM Routing</div>
            <div className="text-slate-200 mt-1">{profileSpecs[selectedProfile].llm}</div>
          </div>
          <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
            <div className="text-slate-500 font-mono text-[10px] uppercase">Visual Budget</div>
            <div className="text-slate-200 mt-1">{profileSpecs[selectedProfile].visual}</div>
          </div>
        </div>
      </Panel>

      {/* Live Gateway / Host OS Metrics */}
      {systemMetrics ? (
        <Panel>
          <PanelHeader
            title={
              <span className="inline-flex items-center gap-2">
                <Cpu className="h-4 w-4 text-emerald-400" />
                <span>Live Host &amp; Python Daemon Telemetry</span>
              </span>
            }
            action={
              <StatusToneText tone="healthy">
                {systemMetrics.source.replace(/_/g, ' ')}
              </StatusToneText>
            }
          />
          <div className="p-4 grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
              <div className="text-slate-500">Host CPU ({systemMetrics.cpuCores} cores)</div>
              <div className="text-lg font-semibold text-slate-100 tabular-nums mt-0.5">
                {systemMetrics.cpuPercent}%
              </div>
              <div className="text-[11px] text-slate-500 truncate">{systemMetrics.cpuModel}</div>
            </div>
            <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
              <div className="text-slate-500">Host RAM</div>
              <div className="text-lg font-semibold text-slate-100 tabular-nums mt-0.5">
                {systemMetrics.ramUsedGb} / {systemMetrics.ramTotalGb} GB
              </div>
              <div className="text-[11px] text-slate-500">
                Gateway RSS: {systemMetrics.gatewayRssMb} MB
              </div>
            </div>
            <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
              <div className="text-slate-500">Python Daemon PID</div>
              <div className="text-lg font-semibold text-slate-100 tabular-nums mt-0.5">
                {systemHealth?.components?.pythonRuntime?.pid ?? '--'}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {systemHealth?.components?.pythonRuntime?.version ?? 'Python 3'} · SQLite v
                {systemHealth?.schemaVersion ?? '--'}
              </div>
            </div>
            <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
              <div className="text-slate-500">Windows Laptop</div>
              <div className="text-lg font-semibold text-amber-300 mt-0.5">
                {systemMetrics.windowsDesktopConnected ? 'Connected' : 'Mode A Needed'}
              </div>
              <div className="text-[11px] text-slate-500">
                {systemMetrics.platform}/{systemMetrics.arch}
              </div>
            </div>
          </div>
        </Panel>
      ) : (
        <EmptyState
          title="Host telemetry probing"
          description="Live host metrics populate automatically from GET /api/system/metrics and GET /api/health."
        />
      )}
    </div>
  );
}

export function MediaDisplayScreen({
  systemMetrics,
  computerDiag,
}: {
  systemMetrics: SystemMetricsSnapshot | null;
  computerDiag: ComputerDiagnosticsPayload | null;
}) {
  const [cinemaMode, setCinemaMode] = useState(false);
  const [mediaTarget, setMediaTarget] = useState('https://www.youtube.com');
  const isWindowsHost = Boolean(
    systemMetrics?.windowsDesktopConnected || computerDiag?.computerControl?.windowsHost,
  );

  return (
    <div className="space-y-5">
      <Panel>
        <PanelHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Tv className="h-4 w-4 text-gold-champagne" />
              <span>TV, Cinema &amp; Multi-Display Routing (Phase 78)</span>
            </span>
          }
          subtitle="YouTube uses official embed/browser playback (no unauthorized scraping). Local video playback via mpv uses a private owner-scoped Windows named pipe."
          action={
            <Button
              size="sm"
              variant={cinemaMode ? 'primary' : 'outline'}
              onClick={() => setCinemaMode((v) => !v)}
            >
              Cinema Mode: {cinemaMode ? 'ON' : 'OFF'}
            </Button>
          }
        />
        <div className="p-4 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3.5 space-y-2">
              <div className="font-semibold text-slate-100 flex items-center gap-1.5">
                <Monitor className="h-4 w-4 text-gold-champagne" />
                <span>Host Playback Target</span>
              </div>
              <div className="font-mono text-slate-400">
                Status:{' '}
                <StatusToneText tone={isWindowsHost ? 'healthy' : 'warning'}>
                  {isWindowsHost ? 'WINDOWS HOST CONNECTED' : 'MODE A WINDOWS HOST REQUIRED'}
                </StatusToneText>
              </div>
              <SelectInput value={mediaTarget} onChange={(e) => setMediaTarget(e.target.value)}>
                <option value="https://www.youtube.com">YouTube Official Browser Playback</option>
                <option value="mpv://local-pipe">Local mpv Named Pipe (Mode A Windows)</option>
              </SelectInput>
            </div>

            <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3.5 space-y-1.5">
              <div className="font-semibold text-slate-100">Security &amp; IPC Policy</div>
              <p className="text-slate-400 leading-relaxed">
                Media routing commands never expose raw network IPC sockets. Local{' '}
                <code className="text-gold-champagne">mpv</code> IPC runs exclusively over an
                owner-scoped pipe when executing on your Windows host.
              </p>
            </div>
          </div>

          {!isWindowsHost && (
            <EmptyState
              title="Display & local audio endpoint switching requires Mode A Windows host"
              description={`Current runtime executes inside ${systemMetrics?.platform ?? 'Linux container'}. Start AYAT natively on Windows to route playback across attached displays.`}
            />
          )}
        </div>
      </Panel>
    </div>
  );
}

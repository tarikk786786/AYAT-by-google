import { Cpu, HardDrive, Info, Monitor, ShieldCheck, Tv, Volume2 } from 'lucide-react';
import { useState } from 'react';
import { VxeCore3D } from '../components/VxeCore3D.tsx';
import { VxeOrb } from '../components/VxeOrb.tsx';
import type {
  AppearanceConfig,
  HardwareSnapshot,
  PersonaConfig,
  SystemMetricsSnapshot,
  VoiceState,
} from '../types/ayat.ts';

export function CompanionAvatarScreen({
  persona,
  onChangePersona,
  voiceState,
  audioLevel,
  appearance,
}: {
  persona: PersonaConfig;
  onChangePersona: (next: PersonaConfig) => void;
  voiceState: VoiceState;
  audioLevel: number;
  appearance: AppearanceConfig;
}) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <section className="lg:col-span-5 rounded-xl bg-[#141923] border border-white/[0.08] p-5 flex flex-col items-center justify-between gap-4">
        <div className="w-full flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-100">{persona.assistantName} Companion Core</span>
          <span className="font-mono text-cyan-300 uppercase">{persona.expressionState}</span>
        </div>

        <VxeOrb
          voiceState={voiceState}
          audioLevel={audioLevel}
          appearance={appearance}
          size={210}
        />

        <div className="w-full rounded-lg bg-[#0E1117] border border-cyan-400/20 p-3 text-xs text-slate-300 flex items-start gap-2">
          <Info className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5" />
          <span>
            <strong>Transparent AI Identity Notice:</strong> AYAT is a personal AI companion and
            operating environment. Emotional warmth stays supportive and respectful with healthy
            human boundaries.
          </span>
        </div>
      </section>

      <section className="lg:col-span-7 rounded-xl bg-[#141923] border border-white/[0.08] p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-100">Companion Persona &amp; Expression</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <label className="space-y-1 block">
            <span className="text-slate-400">Assistant Display Name</span>
            <input
              type="text"
              value={persona.assistantName}
              onChange={(e) => onChangePersona({ ...persona, assistantName: e.target.value })}
              className="w-full rounded-md bg-[#0E1117] border border-white/[0.1] px-3 py-1.5 text-slate-100"
            />
          </label>
          <label className="space-y-1 block">
            <span className="text-slate-400">Owner Call-Name</span>
            <input
              type="text"
              value={persona.ownerName}
              onChange={(e) => onChangePersona({ ...persona, ownerName: e.target.value })}
              className="w-full rounded-md bg-[#0E1117] border border-white/[0.1] px-3 py-1.5 text-slate-100"
            />
          </label>
        </div>

        <div className="space-y-3 text-xs">
          {(
            [
              ['warmth', 'Warmth & Empathy'],
              ['playfulness', 'Playfulness'],
              ['affection', 'Companion Affection'],
              ['formality', 'Formality'],
              ['verbosity', 'Response Verbosity'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="block space-y-1">
              <div className="flex justify-between text-slate-300">
                <span>{label}</span>
                <span className="font-mono text-cyan-300 tabular-nums">{persona[key]}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                value={persona[key]}
                onChange={(e) => onChangePersona({ ...persona, [key]: Number(e.target.value) })}
                className="w-full accent-cyan-400"
              />
            </label>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2">
          {(['calm', 'attentive', 'thinking', 'warm', 'focused'] as PersonaConfig['expressionState'][]).map(
            (expr) => (
              <button
                key={expr}
                type="button"
                onClick={() => onChangePersona({ ...persona, expressionState: expr })}
                className={`rounded-md px-2.5 py-1 text-xs capitalize cursor-pointer ${
                  persona.expressionState === expr
                    ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/35'
                    : 'bg-[#0E1117] text-slate-400 border border-white/[0.08]'
                }`}
              >
                {expr}
              </button>
            ),
          )}
        </div>
      </section>
    </div>
  );
}

export function AppearanceStudioScreen({
  appearance,
  onChangeAppearance,
  voiceState,
}: {
  appearance: AppearanceConfig;
  onChangeAppearance: (next: AppearanceConfig) => void;
  voiceState: VoiceState;
}) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <section className="lg:col-span-5 rounded-xl bg-[#141923] border border-white/[0.08] p-5 flex flex-col items-center justify-center gap-3">
        {appearance.orbLayout === 'core_3d' ? (
          <VxeCore3D voiceState={voiceState} audioLevel={0.2} appearance={appearance} height={225} />
        ) : (
          <VxeOrb voiceState={voiceState} audioLevel={0.18} appearance={appearance} size={220} />
        )}
        <p className="text-xs text-slate-400 text-center">
          Preferences persist locally in browser storage without duplicating AYAT personal memory.
        </p>
      </section>

      <section className="lg:col-span-7 rounded-xl bg-[#141923] border border-white/[0.08] p-5 space-y-5 text-xs">
        <h2 className="text-sm font-semibold text-slate-100">Dark-First Visual Appearance Studio</h2>

        <div className="space-y-2">
          <div className="text-slate-400">Primary Accent Hue</div>
          <div className="flex gap-2">
            {(['cyan', 'violet', 'blue'] as AppearanceConfig['accent'][]).map((acc) => (
              <button
                key={acc}
                type="button"
                onClick={() => onChangeAppearance({ ...appearance, accent: acc })}
                className={`rounded-md px-3.5 py-2 capitalize cursor-pointer ${
                  appearance.accent === acc
                    ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/40 font-medium'
                    : 'bg-[#0E1117] text-slate-400 border border-white/[0.08]'
                }`}
              >
                {acc}
              </button>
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
              <button
                key={val}
                type="button"
                onClick={() => onChangeAppearance({ ...appearance, orbLayout: val })}
                className={`rounded-md px-2.5 py-2 cursor-pointer ${
                  appearance.orbLayout === val
                    ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/40'
                    : 'bg-[#0E1117] text-slate-400 border border-white/[0.08]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-slate-400">Restrained Glow Intensity</div>
          <div className="flex gap-2">
            {(['low', 'balanced', 'high'] as AppearanceConfig['glowIntensity'][]).map((glow) => (
              <button
                key={glow}
                type="button"
                onClick={() => onChangeAppearance({ ...appearance, glowIntensity: glow })}
                className={`rounded-md px-3 py-1.5 capitalize cursor-pointer ${
                  appearance.glowIntensity === glow
                    ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/40'
                    : 'bg-[#0E1117] text-slate-400 border border-white/[0.08]'
                }`}
              >
                {glow}
              </button>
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
              <button
                key={dirVal}
                type="button"
                onClick={() => onChangeAppearance({ ...appearance, uiDirection: dirVal })}
                className={`rounded-md px-3 py-1.5 cursor-pointer ${
                  appearance.uiDirection === dirVal
                    ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/40 font-medium'
                    : 'bg-[#0E1117] text-slate-400 border border-white/[0.08]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-slate-500">
            Written Arabic uses Noto Naskh Arabic and written Urdu uses Noto Nastaliq Urdu
            regardless of shell direction. Spoken AYAT output stays locked to Hinglish &amp; Urdu.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <label className="flex items-center justify-between rounded-lg bg-[#0E1117] border border-white/[0.08] p-3 cursor-pointer">
            <span className="text-slate-200">Particles</span>
            <input
              type="checkbox"
              checked={appearance.particlesEnabled}
              onChange={(e) =>
                onChangeAppearance({ ...appearance, particlesEnabled: e.target.checked })
              }
              className="accent-cyan-400"
            />
          </label>

          <label className="flex items-center justify-between rounded-lg bg-[#0E1117] border border-white/[0.08] p-3 cursor-pointer">
            <span className="text-slate-200">Audio Reactive</span>
            <input
              type="checkbox"
              checked={appearance.audioReactive}
              onChange={(e) =>
                onChangeAppearance({ ...appearance, audioReactive: e.target.checked })
              }
              className="accent-cyan-400"
            />
          </label>

          <label className="flex items-center justify-between rounded-lg bg-[#0E1117] border border-white/[0.08] p-3 cursor-pointer">
            <span className="text-slate-200">Reduced Motion</span>
            <input
              type="checkbox"
              checked={appearance.reducedMotion}
              onChange={(e) =>
                onChangeAppearance({ ...appearance, reducedMotion: e.target.checked })
              }
              className="accent-cyan-400"
            />
          </label>
        </div>
      </section>
    </div>
  );
}

export function HardwareSystemScreen({
  hardware,
  systemMetrics,
}: {
  hardware: HardwareSnapshot | null;
  systemMetrics?: SystemMetricsSnapshot | null;
}) {
  const [selectedProfile, setSelectedProfile] = useState<'Lite' | 'Standard' | 'High'>(
    hardware?.profile ?? 'Standard',
  );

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
      <div className="rounded-xl bg-[#141923] border border-emerald-400/25 p-4 flex items-start gap-3 text-xs">
        <ShieldCheck className="h-4 w-4 text-emerald-300 shrink-0 mt-0.5" />
        <div>
          <strong className="text-emerald-200">No-Ollama Launch Guarantee (Phase 76):</strong> AYAT
          runs cleanly across Lite, Standard, and High hardware profiles without forcing Ollama or
          heavy local GPU models.
        </div>
      </div>

      {/* Adaptive Capability Matrix */}
      <section className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-100">
            Adaptive Hardware Capability Profiles
          </h2>
          <div className="flex gap-1.5">
            {(['Lite', 'Standard', 'High'] as const).map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => setSelectedProfile(tier)}
                className={`rounded-md px-3 py-1 text-xs cursor-pointer ${
                  selectedProfile === tier
                    ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/35'
                    : 'bg-[#0E1117] text-slate-400 border border-white/[0.08]'
                }`}
              >
                {tier}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-3">
            <div className="text-slate-500 font-mono text-[10px] uppercase">Target Machine</div>
            <div className="text-slate-200 mt-1">{profileSpecs[selectedProfile].ram}</div>
          </div>
          <div className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-3">
            <div className="text-slate-500 font-mono text-[10px] uppercase">Voice Stack</div>
            <div className="text-slate-200 mt-1">{profileSpecs[selectedProfile].voice}</div>
          </div>
          <div className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-3">
            <div className="text-slate-500 font-mono text-[10px] uppercase">LLM Routing</div>
            <div className="text-slate-200 mt-1">{profileSpecs[selectedProfile].llm}</div>
          </div>
          <div className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-3">
            <div className="text-slate-500 font-mono text-[10px] uppercase">Visual Budget</div>
            <div className="text-slate-200 mt-1">{profileSpecs[selectedProfile].visual}</div>
          </div>
        </div>
      </section>

      {/* Live Gateway / Host OS Metrics (GET /api/system/metrics) */}
      {systemMetrics && (
        <section className="rounded-xl bg-[#141923] border border-cyan-400/25 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-100 flex items-center gap-2">
              <Cpu className="h-4 w-4 text-emerald-400" />
              <span>Live Gateway Runtime Host Telemetry (`GET /api/system/metrics`)</span>
            </span>
            <span className="rounded px-2 py-0.5 text-[10px] font-mono bg-emerald-500/15 text-emerald-300 uppercase">
              {systemMetrics.source.replace(/_/g, ' ')}
            </span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-3">
              <div className="text-slate-500">Host CPU ({systemMetrics.cpuCores} cores)</div>
              <div className="text-lg font-semibold text-slate-100 tabular-nums mt-0.5">
                {systemMetrics.cpuPercent}%
              </div>
              <div className="text-[11px] text-slate-500 truncate">{systemMetrics.cpuModel}</div>
            </div>
            <div className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-3">
              <div className="text-slate-500">Host RAM</div>
              <div className="text-lg font-semibold text-slate-100 tabular-nums mt-0.5">
                {systemMetrics.ramUsedGb} / {systemMetrics.ramTotalGb} GB
              </div>
              <div className="text-[11px] text-slate-500">Gateway RSS: {systemMetrics.gatewayRssMb} MB</div>
            </div>
            <div className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-3">
              <div className="text-slate-500">OS / Runtime</div>
              <div className="text-lg font-semibold text-slate-100 mt-0.5">
                {systemMetrics.platform}/{systemMetrics.arch}
              </div>
              <div className="text-[11px] text-slate-500">Node {systemMetrics.nodeVersion}</div>
            </div>
            <div className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-3">
              <div className="text-slate-500">Windows Laptop</div>
              <div className="text-lg font-semibold text-amber-300 mt-0.5">
                {systemMetrics.windowsDesktopConnected ? 'Connected' : 'Mode A Needed'}
              </div>
              <div className="text-[11px] text-slate-500">Honest separation</div>
            </div>
          </div>
        </section>
      )}

      {hardware ? (
        <section className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 space-y-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-100 flex items-center gap-2">
              <Cpu className="h-4 w-4 text-cyan-400" />
              <span>Host Telemetry Snapshot</span>
            </span>
            {hardware.isSample && (
              <span className="rounded px-1.5 py-0.5 text-[10px] font-mono bg-amber-500/15 text-amber-300">
                SAMPLE TELEMETRY
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-3">
              <div className="text-slate-500">CPU Load</div>
              <div className="text-lg font-semibold text-slate-100 tabular-nums mt-0.5">
                {hardware.cpuPercent}%
              </div>
              <div className="text-[11px] text-slate-500 truncate">{hardware.cpuModel}</div>
            </div>
            <div className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-3">
              <div className="text-slate-500">Memory</div>
              <div className="text-lg font-semibold text-slate-100 tabular-nums mt-0.5">
                {hardware.ramUsedGb} / {hardware.ramTotalGb} GB
              </div>
              <div className="text-[11px] text-slate-500">Standard footprint</div>
            </div>
            <div className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-3">
              <div className="text-slate-500">GPU / VRAM</div>
              <div className="text-lg font-semibold text-slate-100 tabular-nums mt-0.5">
                {hardware.vramUsedGb} / {hardware.vramTotalGb} GB
              </div>
              <div className="text-[11px] text-slate-500 truncate">{hardware.gpuName}</div>
            </div>
            <div className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-3">
              <div className="text-slate-500 flex items-center gap-1">
                <HardDrive className="h-3 w-3" /> Disk &amp; Battery
              </div>
              <div className="text-lg font-semibold text-slate-100 tabular-nums mt-0.5">
                {hardware.diskFreeGb} GB free
              </div>
              <div className="text-[11px] text-slate-500 tabular-nums">
                Battery: {hardware.batteryPercent ?? 'AC'}%
              </div>
            </div>
          </div>
        </section>
      ) : (
        <div className="rounded-xl bg-[#141923] border border-white/[0.08] p-6 text-xs text-slate-400">
          Host telemetry unavailable while disconnected. Connect Mode A local AYAT host or enable
          SAMPLE preview.
        </div>
      )}
    </div>
  );
}

export function MediaDisplayScreen({ hardware }: { hardware: HardwareSnapshot | null }) {
  const [selectedDisplay, setSelectedDisplay] = useState('DISP-2');
  const [cinemaMode, setCinemaMode] = useState(false);

  return (
    <div className="space-y-5">
      <div className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 space-y-2 text-xs text-slate-300">
        <div className="flex items-center gap-2 font-semibold text-slate-100">
          <Tv className="h-4 w-4 text-cyan-400" />
          <span>TV, Cinema &amp; Multi-Display Routing (Phase 78)</span>
        </div>
        <p className="text-slate-400 leading-relaxed">
          YouTube uses official embed/browser playback fallback (no unauthorized scraping). Local
          video playback via <code className="text-cyan-300">mpv</code> uses a private,
          owner-scoped local Windows named pipe / IPC socket—never exposed over network sockets.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <section className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-100 flex items-center gap-1.5">
              <Monitor className="h-4 w-4 text-cyan-400" />
              <span>Attached Displays</span>
            </span>
            <button
              type="button"
              onClick={() => setCinemaMode((v) => !v)}
              className={`rounded-md px-2.5 py-1 text-xs cursor-pointer ${
                cinemaMode
                  ? 'bg-violet-500/20 text-violet-200 ring-1 ring-violet-400/40'
                  : 'bg-white/[0.06] text-slate-300'
              }`}
            >
              Cinema Mode: {cinemaMode ? 'ON' : 'OFF'}
            </button>
          </div>
          {(hardware?.displays ?? []).length > 0 ? (
            <div className="space-y-2">
              {hardware!.displays.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setSelectedDisplay(d.id)}
                  className={`w-full rounded-lg p-3 text-left text-xs border cursor-pointer ${
                    selectedDisplay === d.id
                      ? 'bg-cyan-500/12 border-cyan-400/35 text-slate-100'
                      : 'bg-[#0E1117] border-white/[0.06] text-slate-400'
                  }`}
                >
                  <div className="font-medium">
                    {d.label} {d.primary ? '· Primary' : ''}
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                    {d.id} · {d.resolution}
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              No host display topology available in disconnected mode.
            </p>
          )}
        </section>

        <section className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 space-y-3">
          <div className="font-semibold text-xs text-slate-100 flex items-center gap-1.5">
            <Volume2 className="h-4 w-4 text-cyan-400" />
            <span>Audio Output &amp; Playback Controls</span>
          </div>
          <div className="space-y-2 text-xs">
            {(hardware?.audioOutputs ?? ['Local host audio unavailable']).map((out) => (
              <div
                key={out}
                className="rounded-lg bg-[#0E1117] border border-white/[0.06] px-3 py-2 text-slate-300 font-mono text-[11px]"
              >
                {out}
              </div>
            ))}
          </div>
          <div className="text-[11px] text-slate-500">
            Target display: <span className="font-mono text-cyan-300">{selectedDisplay}</span> ·
            Commands dispatch only when connected to Mode A Windows host.
          </div>
        </section>
      </div>
    </div>
  );
}

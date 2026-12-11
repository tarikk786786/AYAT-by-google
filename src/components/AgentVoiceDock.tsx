import { Mic, MicOff, Radio, Square, Volume2 } from 'lucide-react';
import type { AppearanceConfig, VoiceState, VoiceStatusPayload } from '../types/ayat.ts';
import { Button } from './ui/Primitives.tsx';
import { VoiceVisualizer } from './VoiceVisualizer.tsx';

interface AgentVoiceDockProps {
  voiceState: VoiceState;
  audioLevel: number;
  appearance: AppearanceConfig;
  voiceStatus?: VoiceStatusPayload | null;
  micActive?: boolean;
  frequencyData?: Uint8Array | null;
  onToggleMic?: () => void;
  onTriggerBargeIn: () => void;
  onSetVoiceState: (next: VoiceState) => void;
}

const VOICE_TRACK_STATES: VoiceState[] = [
  'idle',
  'listening',
  'thinking',
  'speaking',
  'interrupting',
];

export function AgentVoiceDock({
  voiceState,
  audioLevel,
  appearance,
  voiceStatus,
  micActive = false,
  frequencyData = null,
  onToggleMic,
  onTriggerBargeIn,
  onSetVoiceState,
}: AgentVoiceDockProps) {
  const v = voiceStatus?.voice;
  const hwStatus = v?.audioHardware?.status ?? 'probing';

  return (
    <div className="rounded-xl bg-[#0E1315] border border-white/[0.08] p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <Radio className="h-3.5 w-3.5 text-[#C5A46D] shrink-0" />
          <span className="font-medium text-[#F7F2E7]">Live Voice Session Dock</span>
          <span className="text-slate-600">·</span>
          <span className="font-mono text-[#C5A46D] uppercase">{voiceState}</span>
        </div>
        <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400">
          <span>Wake: {v?.wakeWordEnabled ? v.wakeWordPhrase || 'Hey Ayat' : 'OFF'}</span>
          <span>·</span>
          <span>Audio HW: {hwStatus.replace(/_/g, ' ')}</span>
        </div>
      </div>

      <VoiceVisualizer
        voiceState={voiceState}
        audioLevel={audioLevel}
        appearance={appearance}
        frequencyData={frequencyData}
        height={72}
        bars={40}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {VOICE_TRACK_STATES.map((st) => {
            const active = voiceState === st;
            return (
              <button
                key={st}
                type="button"
                onClick={() => {
                  onSetVoiceState(st);
                  if (st === 'interrupting') onTriggerBargeIn();
                }}
                className={`rounded-md px-2.5 py-1 text-[11px] font-mono uppercase transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#103B36]/70 text-[#F7F2E7] border border-[#C5A46D]/60'
                    : 'bg-[#141A1D] text-slate-400 border border-white/[0.06] hover:text-slate-200'
                }`}
              >
                {st === 'interrupting' ? 'Barge-In' : st}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          {onToggleMic && (
            <Button
              variant={micActive ? 'danger' : 'primary'}
              size="sm"
              onClick={onToggleMic}
            >
              {micActive ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              <span>{micActive ? 'Mute Mic' : 'Enable Mic'}</span>
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={onTriggerBargeIn}>
            <Square className="h-3 w-3 text-amber-300" />
            <span>Interrupt TTS</span>
          </Button>
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-mono text-slate-500 tabular-nums">
            <Volume2 className="h-3.5 w-3.5" />
            {Math.round(audioLevel * 100)}%
          </span>
        </div>
      </div>
    </div>
  );
}

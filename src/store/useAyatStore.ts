import { create } from 'zustand';
import type { RuntimeCapabilityItem, SystemMetricsSnapshot, VoiceState } from '../types/ayat.ts';

interface AyatRuntimeStore {
  voiceState: VoiceState;
  audioLevel: number;
  realtimeTransport: 'ws_connected' | 'sse_connected' | 'reconnecting' | 'disconnected';
  capabilities: RuntimeCapabilityItem[];
  systemMetrics: SystemMetricsSnapshot | null;
  statusBanner: string | null;
  setVoiceState: (next: VoiceState) => void;
  setAudioLevel: (level: number) => void;
  setRealtimeTransport: (t: 'ws_connected' | 'sse_connected' | 'reconnecting' | 'disconnected') => void;
  setCapabilities: (caps: RuntimeCapabilityItem[]) => void;
  setSystemMetrics: (metrics: SystemMetricsSnapshot | null) => void;
  setStatusBanner: (msg: string | null) => void;
}

export const useAyatStore = create<AyatRuntimeStore>((set) => ({
  voiceState: 'idle',
  audioLevel: 0,
  realtimeTransport: 'disconnected',
  capabilities: [],
  systemMetrics: null,
  statusBanner: null,
  setVoiceState: (voiceState) => set({ voiceState }),
  setAudioLevel: (audioLevel) => set({ audioLevel }),
  setRealtimeTransport: (realtimeTransport) => set({ realtimeTransport }),
  setCapabilities: (capabilities) => set({ capabilities }),
  setSystemMetrics: (systemMetrics) => set({ systemMetrics }),
  setStatusBanner: (statusBanner) => set({ statusBanner }),
}));

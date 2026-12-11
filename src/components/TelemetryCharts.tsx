import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useMemo } from 'react';
import { PHASES_92 } from '../data/phases92.ts';
import type { CanonicalEventEnvelope, PhaseRecord, ProviderRegistryItem } from '../types/ayat.ts';
import { EmptyState, Panel, PanelHeader } from './ui/Primitives.tsx';

export function ProviderLatencyChart({ providers }: { providers: ProviderRegistryItem[] }) {
  const data = useMemo(
    () =>
      providers
        .filter((p) => !p.localFirst)
        .map((p) => ({
          name: p.name.split(' ')[0],
          latencyMs: p.lastLatencyMs ?? 0,
          requests: p.requestsTotal ?? 0,
          ok: p.requestsSucceeded ?? 0,
          configured: p.configuredInEnv ? 1 : 0,
        })),
    [providers],
  );

  const hasTested = data.some((d) => d.latencyMs > 0 || d.requests > 0);

  return (
    <Panel>
      <PanelHeader
        title="Provider Latency & Request Telemetry"
        subtitle="Measured HTTP probe latency (ms) and request counts from /api/providers"
      />
      <div className="p-4 h-60 min-w-0 w-full overflow-hidden">
        {!hasTested ? (
          <EmptyState
            className="h-full py-6"
            title="No live provider probes measured yet"
            description="Run Test & Retry or Verify All Providers to record real response latencies."
          />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
              <XAxis dataKey="name" stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0E1315',
                  borderColor: 'rgba(197,164,109,0.28)',
                  borderRadius: '8px',
                  fontSize: '12px',
                  color: '#F7F2E7',
                }}
              />
              <Bar dataKey="latencyMs" name="Latency (ms)" fill="#C5A46D" radius={[4, 4, 0, 0]} />
              <Bar dataKey="requests" name="Requests" fill="#34d399" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </Panel>
  );
}

export function LiveEventActivityChart({ events }: { events: CanonicalEventEnvelope[] }) {
  const series = useMemo(() => {
    if (events.length === 0) return [];
    const buckets = new Map<string, { label: string; runtime: number; gateway: number; total: number }>();
    const ordered = [...events].reverse();
    for (const ev of ordered) {
      const dt = new Date(ev.timestamp);
      const label = Number.isNaN(dt.getTime())
        ? 'now'
        : dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const prev = buckets.get(label) ?? { label, runtime: 0, gateway: 0, total: 0 };
      if (ev.source === 'ayat_runtime' || ev.source === 'voice_pipeline') prev.runtime += 1;
      else prev.gateway += 1;
      prev.total += 1;
      buckets.set(label, prev);
    }
    return Array.from(buckets.values()).slice(-12);
  }, [events]);

  return (
    <Panel>
      <PanelHeader
        title="Canonical Event Volume"
        subtitle="Real-time SQLite audit + WebSocket/SSE gateway events grouped by minute"
      />
      <div className="p-4 h-60 min-w-0 w-full overflow-hidden">
        {series.length === 0 ? (
          <EmptyState
            className="h-full py-6"
            title="Awaiting live gateway events"
            description="Canonical audit events and WebSocket activity appear here as requests execute."
          />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={series} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
              <defs>
                <linearGradient id="ayatRuntimeFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#C5A46D" stopOpacity={0.38} />
                  <stop offset="95%" stopColor="#C5A46D" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="ayatGatewayFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#34d399" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#34d399" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
              <XAxis dataKey="label" stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0E1315',
                  borderColor: 'rgba(197,164,109,0.28)',
                  borderRadius: '8px',
                  fontSize: '12px',
                  color: '#F7F2E7',
                }}
              />
              <Area
                type="monotone"
                dataKey="runtime"
                name="Python Runtime / Voice"
                stroke="#C5A46D"
                fill="url(#ayatRuntimeFill)"
                strokeWidth={2}
              />
              <Area
                type="monotone"
                dataKey="gateway"
                name="Gateway / Permissions"
                stroke="#34d399"
                fill="url(#ayatGatewayFill)"
                strokeWidth={2}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </Panel>
  );
}

export function PhaseSpecDistributionChart({ phases = PHASES_92 }: { phases?: PhaseRecord[] }) {
  const data = useMemo(() => {
    const groups = new Map<string, { group: string; tested: number; active: number; remaining: number }>();
    for (const p of phases) {
      const short = p.group.split('·')[0].trim().replace('Phases ', 'P');
      const row = groups.get(short) ?? { group: short, tested: 0, active: 0, remaining: 0 };
      if (p.status === 'Tested' || p.status === 'Hardware verified' || p.status === 'Complete') row.tested += 1;
      else if (p.status === 'Implemented / unverified' || p.status === 'In progress') row.active += 1;
      else row.remaining += 1;
      groups.set(short, row);
    }
    return Array.from(groups.values());
  }, [phases]);

  return (
    <Panel>
      <PanelHeader
        title="92-Phase Specification Coverage"
        subtitle="Verified, active, and remaining phases across the 8 master architectural cohorts"
      />
      <div className="p-4 h-60 min-w-0 w-full overflow-hidden">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
            <XAxis dataKey="group" stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
            <YAxis stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
            <Tooltip
              contentStyle={{
                backgroundColor: '#0E1315',
                borderColor: 'rgba(197,164,109,0.28)',
                borderRadius: '8px',
                fontSize: '12px',
                color: '#F7F2E7',
              }}
            />
            <Bar dataKey="tested" stackId="a" name="Tested" fill="#34d399" />
            <Bar dataKey="active" stackId="a" name="Active / Unverified" fill="#C5A46D" />
            <Bar dataKey="remaining" stackId="a" name="Prototype / Blocked / Pending" fill="#1F2933" />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  );
}

import type {
  ControlPlaneStatusPayload,
  SystemHealthPayload,
  SystemMetricsSnapshot,
  WorkerStatusPayload,
} from '../../types/ayat.ts';

interface CellProps {
  label: string;
  lamp: 'live' | 'down' | 'unknown';
  detail: string;
}

function lampClass(lamp: CellProps['lamp']): string {
  if (lamp === 'live') return 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.5)]';
  if (lamp === 'down') return 'bg-rose-400 shadow-[0_0_10px_rgba(244,63,94,0.5)]';
  return 'bg-[#7e8b97] shadow-[0_0_10px_rgba(126,139,151,0.4)]';
}

function Cell({ label, lamp, detail }: CellProps) {
  return (
    <span className="inline-flex items-center gap-1.5 min-w-0">
      <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${lampClass(lamp)}`} aria-hidden="true" />
      <span className="text-[#9aa5b1] uppercase tracking-wider">{label}</span>
      <span className="text-ivory-warm/90 truncate font-mono">{detail}</span>
    </span>
  );
}

interface HUDTelemetryProps {
  systemHealth: SystemHealthPayload | null;
  workerStatus: WorkerStatusPayload | null;
  controlPlane: ControlPlaneStatusPayload | null;
  connectionStatus: string;
}

export function HUDTelemetry({
  systemHealth,
  workerStatus,
  controlPlane,
  connectionStatus,
}: HUDTelemetryProps) {
  const components = systemHealth?.components;
  const pyStatus = components?.pythonRuntime?.status;
  const engineLamp =
    pyStatus === 'running' || pyStatus === 'healthy' ? 'live' : pyStatus ? 'down' : 'unknown';
  const pyPid = components?.pythonRuntime?.pid ?? null;

  const dbStatus = components?.database?.status;
  const dbLamp = dbStatus === 'ok' || dbStatus === 'healthy' ? 'live' : dbStatus ? 'down' : 'unknown';
  const schema = components?.database?.schemaVersion ?? systemHealth?.schemaVersion;

  const workerRunning = workerStatus?.worker?.running ?? components?.taskWorker?.running;
  const workerLamp = workerRunning === true ? 'live' : workerRunning === false ? 'down' : 'unknown';
  const workerTicks = workerStatus?.worker?.ticks ?? components?.taskWorker?.ticks;

  const mcpConnected = components?.mcpConnectivity?.connectedServers;
  const mcpLamp = mcpConnected === undefined ? 'unknown' : mcpConnected > 0 ? 'live' : 'unknown';

  const locked = controlPlane?.emergencyLocked;
  const lockLamp = locked === true ? 'down' : locked === false ? 'live' : 'unknown';

  const transportLamp =
    connectionStatus === 'connected' ? 'live' : connectionStatus === 'disconnected' ? 'down' : 'unknown';

  return (
    <footer
      aria-label="Engine status"
      className="fixed bottom-6 left-6 z-40 flex flex-col gap-1.5 px-4 py-3 rounded-2xl border border-ivory-warm/[0.08] bg-[#0a0d0f]/70 backdrop-blur-md shadow-[0_12px_48px_rgba(0,0,0,0.6)] text-[10px] font-mono"
    >
      <span className="text-gold-champagne uppercase tracking-wider text-xs">ayat engine</span>
      <Cell label="Runtime" lamp={engineLamp} detail={pyPid ? `live · pid ${pyPid}` : 'no probe'} />
      <Cell label="DB" lamp={dbLamp} detail={schema != null ? `v${schema}` : 'no probe'} />
      <Cell label="Worker" lamp={workerLamp} detail={workerTicks !== undefined ? `${workerTicks} ticks` : 'no probe'} />
      <Cell label="MCP" lamp={mcpLamp} detail={mcpConnected !== undefined ? `${mcpConnected} connected` : 'no probe'} />
      <Cell label="Lock" lamp={lockLamp} detail={locked === true ? 'STOPPED' : locked === false ? 'clear' : 'no probe'} />
      <Cell label="Link" lamp={transportLamp} detail={connectionStatus} />
    </footer>
  );
}

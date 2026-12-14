import type {
  ConnectionStatus,
  ControlPlaneStatusPayload,
  SystemHealthPayload,
  WorkerStatusPayload,
} from '../types/ayat.ts';

interface EngineStatusStripProps {
  systemHealth: SystemHealthPayload | null;
  workerStatus: WorkerStatusPayload | null;
  controlPlane: ControlPlaneStatusPayload | null;
  connectionStatus: ConnectionStatus;
  lastSyncAt: string | null;
}

type Lamp = 'live' | 'down' | 'unknown';

function lampClass(lamp: Lamp): string {
  if (lamp === 'live') return 'bg-emerald-400';
  if (lamp === 'down') return 'bg-rose-400';
  return 'bg-[#7E8B97]';
}

/**
 * Probe-backed ENGINE footer strip. Every lamp is derived from the last
 * successful health/worker/control-plane probe payload — a missing probe
 * renders "unknown" (grey), never an unconditional green dot.
 */
export function EngineStatusStrip({
  systemHealth,
  workerStatus,
  controlPlane,
  connectionStatus,
  lastSyncAt,
}: EngineStatusStripProps) {
  const components = systemHealth?.components;
  const pyStatus = components?.pythonRuntime?.status;
  const engineLamp: Lamp =
    pyStatus === 'running' || pyStatus === 'healthy' ? 'live' : pyStatus ? 'down' : 'unknown';
  const pyPid = components?.pythonRuntime?.pid ?? null;

  const dbStatus = components?.database?.status;
  const dbLamp: Lamp =
    dbStatus === 'ok' || dbStatus === 'healthy' ? 'live' : dbStatus ? 'down' : 'unknown';
  const schema = components?.database?.schemaVersion ?? systemHealth?.schemaVersion;

  const workerRunning = workerStatus?.worker?.running ?? components?.taskWorker?.running;
  const workerLamp: Lamp = workerRunning === true ? 'live' : workerRunning === false ? 'down' : 'unknown';
  const workerTicks = workerStatus?.worker?.ticks ?? components?.taskWorker?.ticks;

  const mcpConnected = components?.mcpConnectivity?.connectedServers;
  const mcpLamp: Lamp =
    mcpConnected === undefined ? 'unknown' : mcpConnected > 0 ? 'live' : 'unknown';

  const locked = controlPlane?.emergencyLocked;
  const lockLamp: Lamp = locked === true ? 'down' : locked === false ? 'live' : 'unknown';

  const transportLamp: Lamp =
    connectionStatus === 'connected' ? 'live' : connectionStatus === 'disconnected' ? 'down' : 'unknown';

  const cell = (label: string, lamp: Lamp, detail: string) => (
    <span className="inline-flex items-center gap-1.5 min-w-0">
      <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${lampClass(lamp)}`} aria-hidden="true" />
      <span className="text-[#9AA5B1] uppercase">{label}</span>
      <span className="text-ivory-warm/90 truncate">{detail}</span>
    </span>
  );

  return (
    <footer
      aria-label="Engine status (probe-backed)"
      className="shrink-0 border-t border-ivory-warm/[0.08] bg-[#0C1113]/95 px-3 sm:px-5 py-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] font-mono"
    >
      <span className="text-gold-champagne uppercase tracking-wide">Engine</span>
      {cell('Runtime', engineLamp, pyPid ? `live · pid ${pyPid}` : 'no probe')}
      {cell('DB', dbLamp, schema != null ? `v${schema}` : 'no probe')}
      {cell('Worker', workerLamp, workerTicks !== undefined ? `${workerTicks} ticks` : 'no probe')}
      {cell('MCP', mcpLamp, mcpConnected !== undefined ? `${mcpConnected} connected` : 'no probe')}
      {cell('Lock', lockLamp, locked === true ? 'STOPPED' : locked === false ? 'clear' : 'no probe')}
      {cell('Link', transportLamp, connectionStatus)}
      <span className="ml-auto text-[#7E8B97] tabular-nums hidden md:inline">
        {lastSyncAt ? `synced ${new Date(lastSyncAt).toLocaleTimeString()}` : 'sync pending'}
      </span>
    </footer>
  );
}

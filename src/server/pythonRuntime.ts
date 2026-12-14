/**
 * AYAT Cross-Platform Python Discovery & Supervised Persistent Runtime Bridge
 *
 * - Resolves Python executable once during startup (Windows & Linux safe, zero shell interpolation):
 *     1. process.env.AYAT_PYTHON
 *     2. Project virtualenv (ayat_runtime/.venv or .venv)
 *     3. Windows `py -3` launcher
 *     4. `python`
 *     5. `python3`
 * - Supervises ONE persistent `ayat_runtime/daemon.py` process via newline-delimited JSON-RPC.
 * - Supports correlation IDs, per-request timeouts, streaming chunk callbacks, graceful cancellation,
 *   bounded exponential-backoff restarts, stderr logging, and clean orphan-free shutdown.
 */

import { type ChildProcessWithoutNullStreams, execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

export interface PythonDependencyStatus {
  sqlite3: boolean;
  fts5: boolean;
  fastapi: boolean;
  uvicorn: boolean;
  sounddevice: boolean;
  pywinauto: boolean;
  playwright: boolean;
  fasterWhisper: boolean;
  edgeTts: boolean;
}

export interface PythonDiscoveryInfo {
  found: boolean;
  executable: string | null;
  prefixArgs: string[];
  version: string | null;
  venvActive: boolean;
  venvPath: string | null;
  platform: NodeJS.Platform;
  dependencies: PythonDependencyStatus;
  failureReason: string | null;
}

export interface RuntimeProcessStatus {
  running: boolean;
  healthy: boolean;
  pid: number | null;
  startedAt: string | null;
  uptimeMs: number;
  restartCount: number;
  degraded: boolean;
  lastError: string | null;
  inFlightRequests: number;
  discovery: PythonDiscoveryInfo;
}

export interface BridgeResult {
  ok: boolean;
  error?: string;
  [key: string]: unknown;
}

interface Candidate {
  command: string;
  prefixArgs: string[];
  venvPath: string | null;
}

function buildPythonCandidates(rootDir: string): Candidate[] {
  const candidates: Candidate[] = [];
  const isWin = process.platform === 'win32';

  const envPy = process.env.AYAT_PYTHON?.trim();
  if (envPy) {
    candidates.push({ command: envPy, prefixArgs: [], venvPath: null });
  }

  const venvRelPaths = isWin
    ? [
        path.join(rootDir, 'ayat_runtime', '.venv', 'Scripts', 'python.exe'),
        path.join(rootDir, '.venv', 'Scripts', 'python.exe'),
      ]
    : [
        path.join(rootDir, 'ayat_runtime', '.venv', 'bin', 'python'),
        path.join(rootDir, '.venv', 'bin', 'python'),
      ];

  for (const vp of venvRelPaths) {
    if (fs.existsSync(vp)) {
      candidates.push({
        command: vp,
        prefixArgs: [],
        venvPath: path.dirname(path.dirname(vp)),
      });
    }
  }

  if (isWin) {
    candidates.push({ command: 'py', prefixArgs: ['-3'], venvPath: null });
    candidates.push({ command: 'python', prefixArgs: [], venvPath: null });
    candidates.push({ command: 'python3', prefixArgs: [], venvPath: null });
  } else {
    candidates.push({ command: 'python3', prefixArgs: [], venvPath: null });
    candidates.push({ command: 'python', prefixArgs: [], venvPath: null });
  }

  return candidates;
}

const PROBE_SNIPPET = [
  'import importlib.util, json, sqlite3, sys',
  'def has_mod(m): return importlib.util.find_spec(m) is not None',
  'fts5 = False',
  'try:',
  '    c = sqlite3.connect(":memory:")',
  '    c.execute("CREATE VIRTUAL TABLE t USING fts5(x)")',
  '    fts5 = True',
  '    c.close()',
  'except Exception:',
  '    fts5 = False',
  'print(json.dumps({',
  '    "version": f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}",',
  '    "major": sys.version_info.major,',
  '    "minor": sys.version_info.minor,',
  '    "executable": sys.executable,',
  '    "venv": sys.prefix != getattr(sys, "base_prefix", sys.prefix),',
  '    "deps": {',
  '        "sqlite3": True,',
  '        "fts5": fts5,',
  '        "fastapi": has_mod("fastapi"),',
  '        "uvicorn": has_mod("uvicorn"),',
  '        "sounddevice": has_mod("sounddevice"),',
  '        "fasterWhisper": has_mod("faster_whisper"),',
  '        "edgeTts": has_mod("edge_tts"),',
  '        "pywinauto": has_mod("pywinauto"),',
  '        "playwright": has_mod("playwright"),',
  '    }',
  '}))',
].join('\n');

export function discoverPythonExecutable(rootDir: string): PythonDiscoveryInfo {
  const candidates = buildPythonCandidates(rootDir);
  const errors: string[] = [];
  let bestFallback: PythonDiscoveryInfo | null = null;
  let bestScore = -1;

  for (const cand of candidates) {
    try {
      const raw = execFileSync(cand.command, [...cand.prefixArgs, '-c', PROBE_SNIPPET], {
        cwd: rootDir,
        encoding: 'utf8',
        timeout: 4500,
        stdio: ['ignore', 'pipe', 'pipe'],
      }).trim();

      const parsed = JSON.parse(raw) as {
        version: string;
        major: number;
        minor: number;
        executable: string;
        venv: boolean;
        deps: PythonDependencyStatus;
      };

      if (parsed.major < 3 || (parsed.major === 3 && parsed.minor < 10)) {
        errors.push(`${cand.command}: Python ${parsed.version} < 3.10`);
        continue;
      }

      // Voice-critical deps decide the winner: an interpreter without
      // faster_whisper/edge_tts leaves local STT/TTS silently not-ready
      // even though the daemon itself boots. Keep the first compatible
      // candidate as fallback so a voice-less env still runs the brain.
      const voiceScore =
        (parsed.deps.fasterWhisper ? 2 : 0) + (parsed.deps.edgeTts ? 1 : 0);
      const info: PythonDiscoveryInfo = {
        found: true,
        executable: cand.command,
        prefixArgs: cand.prefixArgs,
        version: parsed.version,
        venvActive: Boolean(cand.venvPath || parsed.venv),
        venvPath: cand.venvPath,
        platform: process.platform,
        dependencies: parsed.deps,
        failureReason: null,
      };
      if (voiceScore >= 3) return info;
      bestFallback ??= info;
      if (voiceScore > bestScore) {
        bestScore = voiceScore;
        bestFallback = info;
      }
      continue;
    } catch (err) {
      errors.push(`${cand.command}: ${err instanceof Error ? err.message.split('\n')[0] : String(err)}`);
    }
  }

  if (bestFallback) return bestFallback;

  return {
    found: false,
    executable: null,
    prefixArgs: [],
    version: null,
    venvActive: false,
    venvPath: null,
    platform: process.platform,
    dependencies: {
      sqlite3: false,
      fts5: false,
      fastapi: false,
      uvicorn: false,
      sounddevice: false,
      pywinauto: false,
      playwright: false,
      fasterWhisper: false,
      edgeTts: false,
    },
    failureReason: `No compatible Python 3.10+ interpreter found (${errors.slice(0, 3).join('; ')})`,
  };
}

interface PendingRequest {
  op: string;
  correlationId: string;
  resolve: (value: BridgeResult) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
  onStreamChunk?: (chunk: Record<string, unknown>) => void;
}

export class PersistentPythonRuntime {
  private readonly rootDir: string;
  private readonly discovery: PythonDiscoveryInfo;
  private child: ChildProcessWithoutNullStreams | null = null;
  private startedAtMs: number | null = null;
  private restartCount = 0;
  private recentRestartTimestamps: number[] = [];
  private degraded = false;
  private shuttingDown = false;
  private lastError: string | null = null;
  private startPromise: Promise<void> | null = null;
  private readonly pending = new Map<string, PendingRequest>();
  private readonly stderrTail: string[] = [];
  private readonly maxRestartsPerMinute = 5;

  constructor(rootDir: string) {
    this.rootDir = rootDir;
    this.discovery = discoverPythonExecutable(rootDir);
    if (!this.discovery.found) {
      this.degraded = true;
      this.lastError = this.discovery.failureReason;
    }
  }

  public getDiscovery(): PythonDiscoveryInfo {
    return this.discovery;
  }

  public getStderrTail(): string[] {
    return [...this.stderrTail];
  }

  public getStatus(): RuntimeProcessStatus {
    const running = Boolean(this.child && !this.child.killed && this.child.exitCode === null);
    return {
      running,
      healthy: running && !this.degraded,
      pid: running && this.child?.pid ? this.child.pid : null,
      startedAt: this.startedAtMs ? new Date(this.startedAtMs).toISOString() : null,
      uptimeMs: running && this.startedAtMs ? Date.now() - this.startedAtMs : 0,
      restartCount: this.restartCount,
      degraded: this.degraded,
      lastError: this.lastError,
      inFlightRequests: this.pending.size,
      discovery: this.discovery,
    };
  }

  public async ensureStarted(): Promise<void> {
    if (this.shuttingDown) {
      throw new Error('Python runtime is shutting down.');
    }
    if (!this.discovery.found || !this.discovery.executable) {
      throw new Error(this.discovery.failureReason ?? 'Python interpreter unavailable.');
    }
    if (this.child && !this.child.killed && this.child.exitCode === null) {
      return;
    }
    if (this.startPromise) {
      return this.startPromise;
    }
    this.startPromise = this.spawnDaemon().finally(() => {
      this.startPromise = null;
    });
    return this.startPromise;
  }

  private async spawnDaemon(): Promise<void> {
    if (!this.discovery.executable) {
      throw new Error('No Python executable resolved.');
    }
    const daemonScript = path.join(this.rootDir, 'ayat_runtime', 'daemon.py');
    const pythonPath = path.join(this.rootDir, 'ayat_runtime');

    const child = spawn(
      this.discovery.executable,
      [...this.discovery.prefixArgs, '-u', daemonScript],
      {
        cwd: this.rootDir,
        env: {
          ...process.env,
          PYTHONPATH: pythonPath,
          PYTHONIOENCODING: 'utf-8',
          PYTHONUNBUFFERED: '1',
        },
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      },
    );

    this.child = child;
    this.startedAtMs = Date.now();
    this.degraded = false;
    this.lastError = null;

    const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
    rl.on('line', (line) => this.handleStdoutLine(line));

    const errRl = readline.createInterface({ input: child.stderr, crlfDelay: Infinity });
    errRl.on('line', (line) => {
      const clean = line.trim();
      if (!clean) return;
      this.stderrTail.push(clean);
      if (this.stderrTail.length > 50) this.stderrTail.shift();
    });

    child.on('error', (err) => {
      this.lastError = err.message;
      this.rejectAllPending(new Error(`AYAT Python daemon error: ${err.message}`));
    });

    child.on('exit', (code, signal) => {
      rl.close();
      errRl.close();
      if (this.child === child) {
        this.child = null;
      }
      const reason = `Python daemon exited (code=${code ?? 'null'}, signal=${signal ?? 'none'})`;
      this.rejectAllPending(new Error(reason));

      if (!this.shuttingDown) {
        this.lastError = reason;
        this.scheduleBoundedRestart();
      }
    });

    // Wait briefly and verify daemon responds to an immediate ping
    await this.requestInternal('ping', {}, { timeoutMs: 6000 });
  }

  private scheduleBoundedRestart(): void {
    const now = Date.now();
    this.recentRestartTimestamps = this.recentRestartTimestamps.filter((t) => now - t < 60_000);
    if (this.recentRestartTimestamps.length >= this.maxRestartsPerMinute) {
      this.degraded = true;
      this.lastError = `Python daemon exceeded ${this.maxRestartsPerMinute} restarts/min; marked degraded.`;
      return;
    }
    this.recentRestartTimestamps.push(now);
    this.restartCount += 1;
    const delayMs = Math.min(8000, 400 * 2 ** (this.recentRestartTimestamps.length - 1));
    setTimeout(() => {
      if (this.shuttingDown || this.child) return;
      void this.ensureStarted().catch((err) => {
        this.lastError = err instanceof Error ? err.message : String(err);
      });
    }, delayMs).unref();
  }

  private handleStdoutLine(line: string): void {
    const trimmed = line.trim();
    if (!trimmed) return;
    let frame: Record<string, unknown>;
    try {
      frame = JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
      this.stderrTail.push(`[non-json stdout] ${trimmed.slice(0, 160)}`);
      return;
    }

    const reqId = typeof frame.requestId === 'string' ? frame.requestId : null;
    if (!reqId) return;

    const entry = this.pending.get(reqId);
    if (!entry) return;

    if (frame.type === 'stream_chunk') {
      entry.onStreamChunk?.(frame);
      return;
    }

    clearTimeout(entry.timer);
    this.pending.delete(reqId);
    const result = (frame.result as BridgeResult | undefined) ?? {
      ok: Boolean(frame.ok),
      error: typeof frame.error === 'string' ? frame.error : undefined,
    };
    entry.resolve(result);
  }

  private rejectAllPending(err: Error): void {
    for (const [id, entry] of this.pending.entries()) {
      clearTimeout(entry.timer);
      entry.reject(err);
      this.pending.delete(id);
    }
  }

  public async request<T extends BridgeResult = BridgeResult>(
    op: string,
    payload: Record<string, unknown> = {},
    options?: {
      timeoutMs?: number;
      correlationId?: string;
      onStreamChunk?: (chunk: Record<string, unknown>) => void;
      signal?: AbortSignal;
    },
  ): Promise<T> {
    if (options?.signal?.aborted) {
      throw new Error(`Request "${op}" was aborted before execution.`);
    }
    await this.ensureStarted();
    return this.requestInternal<T>(op, payload, options);
  }

  private requestInternal<T extends BridgeResult = BridgeResult>(
    op: string,
    payload: Record<string, unknown>,
    options?: {
      timeoutMs?: number;
      correlationId?: string;
      onStreamChunk?: (chunk: Record<string, unknown>) => void;
      signal?: AbortSignal;
    },
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (options?.signal?.aborted) {
        reject(new Error(`Request "${op}" aborted.`));
        return;
      }
      if (!this.child || this.child.killed || !this.child.stdin.writable) {
        reject(new Error('Persistent Python daemon is not writable.'));
        return;
      }

      const requestId = `req-${crypto.randomUUID().slice(0, 12)}`;
      const correlationId = options?.correlationId ?? `corr-${crypto.randomBytes(4).toString('hex')}`;
      const timeoutMs = options?.timeoutMs ?? 20_000;
      const signal = options?.signal;

      let settled = false;
      const onAbort = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.pending.delete(requestId);
        this.sendCancelFrame(requestId);
        reject(new Error(`Request "${op}" aborted.`));
      };

      const cleanup = () => {
        if (signal) {
          signal.removeEventListener('abort', onAbort);
        }
      };

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        const active = this.pending.get(requestId);
        if (!active) return;
        this.pending.delete(requestId);
        this.sendCancelFrame(requestId);
        reject(new Error(`Python runtime timeout after ${timeoutMs}ms on op "${op}"`));
      }, timeoutMs);

      if (signal) {
        signal.addEventListener('abort', onAbort, { once: true });
      }

      this.pending.set(requestId, {
        op,
        correlationId,
        resolve: (val) => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve(val as T);
        },
        reject: (err) => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(err);
        },
        timer,
        onStreamChunk: options?.onStreamChunk,
      });

      const envelope = JSON.stringify({ requestId, correlationId, op, payload });
      this.child.stdin.write(`${envelope}\n`, 'utf8', (err) => {
        if (err && !settled) {
          settled = true;
          cleanup();
          clearTimeout(timer);
          this.pending.delete(requestId);
          reject(err);
        }
      });
    });
  }

  public sendCancelFrame(targetRequestId: string): void {
    if (!this.child || this.child.killed || !this.child.stdin.writable) return;
    const frame = JSON.stringify({
      requestId: `cancel-${crypto.randomBytes(4).toString('hex')}`,
      op: 'runtime.cancel',
      payload: { targetRequestId },
    });
    this.child.stdin.write(`${frame}\n`, 'utf8');
  }

  public async shutdown(): Promise<void> {
    this.shuttingDown = true;
    const child = this.child;
    if (!child || child.killed) return;

    try {
      await this.requestInternal('runtime.shutdown', {}, { timeoutMs: 2500 });
    } catch {
      // Fallback to graceful signal below
    }

    if (this.child && this.child.exitCode === null) {
      this.child.kill('SIGTERM');
      await new Promise((r) => setTimeout(r, 300));
      if (this.child && this.child.exitCode === null) {
        this.child.kill('SIGKILL');
      }
    }
    this.child = null;
  }
}

let singletonRuntime: PersistentPythonRuntime | null = null;

export function getPersistentPythonRuntime(rootDir: string): PersistentPythonRuntime {
  if (!singletonRuntime) {
    singletonRuntime = new PersistentPythonRuntime(rootDir);
  }
  return singletonRuntime;
}

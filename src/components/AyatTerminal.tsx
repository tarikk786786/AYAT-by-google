import { Eraser, TerminalSquare } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  executeRuntimeTool,
  fetchAuditEvents,
  fetchComputerDiagnostics,
  fetchMcpServers,
  fetchMemories,
  fetchServerProviders,
  fetchSystemHealth,
  fetchTasks,
  fetchToolHistory,
  fetchVoiceStatus,
  fetchWorkerStatus,
  probeMcpServerAuthed,
  triggerVoiceBargeIn,
} from '../lib/ayatClient.ts';
import type { CanonicalEventEnvelope } from '../types/ayat.ts';
import { Button, Panel, PanelHeader } from './ui/Primitives.tsx';

// xterm.js types are type-only (erased at runtime, zero bundle cost).
import type { Terminal as TerminalType } from '@xterm/xterm';
import type { FitAddon as FitAddonType } from '@xterm/addon-fit';

interface AyatTerminalProps {
  events: CanonicalEventEnvelope[];
  height?: number;
}

const HELP_LINES = [
  'AYAT Studio Runtime Console — Connected to Live Gateway & Python Daemon',
  'Commands:',
  '  help                  Show available commands',
  '  health                Inspect GET /api/health (daemon PID, DB, worker, brain)',
  '  worker                Inspect GET /api/worker/status',
  '  tools                 List Python runtime tools + recent SQLite execution history',
  '  run <tool> [json]     Execute a Python runtime tool (POST /api/tools/:id/execute)',
  '  mcp                   List MCP servers (GET /api/mcp/servers)',
  '  probe <mcpId>         Run live JSON-RPC 2.0 handshake against an MCP server',
  '  memory [query]        Search FTS5 SQLite memory (GET /api/memory)',
  '  tasks                 List SQLite tasks (GET /api/tasks)',
  '  providers             Summarize live provider health & latency',
  '  voice                 Inspect voice pipeline & hardware probe',
  '  barge                 Trigger POST /api/voice/interrupt',
  '  computer              Inspect Windows host & emergency stop boundaries',
  '  audit                 Show latest canonical audit events',
  '  clear                 Clear terminal output',
];

export function AyatTerminal({ events, height = 340 }: AyatTerminalProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const termRef = useRef<TerminalType | null>(null);
  const fitRef = useRef<FitAddonType | null>(null);
  const inputBufferRef = useRef('');
  const [tailEvents, setTailEvents] = useState(true);
  const seenEventsRef = useRef<Set<string>>(new Set());

  const writePrompt = useCallback((term: TerminalType) => {
    term.write('\r\n\x1b[36mayat>\x1b[0m ');
  }, []);

  const runCommand = useCallback(
    async (rawCmd: string) => {
      const term = termRef.current;
      if (!term) return;
      const trimmed = rawCmd.trim();
      if (!trimmed) {
        writePrompt(term);
        return;
      }

      const [cmd, ...rest] = trimmed.split(/\s+/);
      const argStr = rest.join(' ');
      const writeJson = (obj: unknown) => {
        const lines = JSON.stringify(obj, null, 2).split('\n');
        for (const l of lines) term.writeln(l);
      };

      try {
        switch (cmd.toLowerCase()) {
          case 'help':
            for (const line of HELP_LINES) term.writeln(line);
            break;
          case 'clear':
            term.clear();
            break;
          case 'health':
            writeJson(await fetchSystemHealth());
            break;
          case 'worker':
            writeJson(await fetchWorkerStatus());
            break;
          case 'tools': {
            const hist = await fetchToolHistory(10);
            writeJson(hist);
            break;
          }
          case 'run': {
            const toolName = rest[0];
            if (!toolName) {
              term.writeln('\x1b[33mUsage: run <toolId> [jsonArguments]\x1b[0m');
              break;
            }
            const jsonRaw = rest.slice(1).join(' ');
            let parsedArgs: Record<string, unknown> = {};
            if (jsonRaw) {
              parsedArgs = JSON.parse(jsonRaw) as Record<string, unknown>;
            }
            writeJson(await executeRuntimeTool(toolName, parsedArgs));
            break;
          }
          case 'mcp':
            writeJson(await fetchMcpServers());
            break;
          case 'probe': {
            if (!argStr) {
              term.writeln('\x1b[33mUsage: probe <mcpServerId>\x1b[0m');
              break;
            }
            writeJson(await probeMcpServerAuthed(argStr));
            break;
          }
          case 'memory':
            writeJson(await fetchMemories(argStr));
            break;
          case 'tasks':
            writeJson(await fetchTasks());
            break;
          case 'providers': {
            const res = await fetchServerProviders();
            for (const p of res.providers) {
              term.writeln(
                `${p.id.padEnd(14)} | ${p.health.padEnd(18)} | ${p.lastLatencyMs ?? '--'} ms | env=${String(p.configuredInEnv)}`,
              );
            }
            break;
          }
          case 'voice':
            writeJson(await fetchVoiceStatus());
            break;
          case 'barge':
            writeJson(await triggerVoiceBargeIn('xterm_console_interrupt'));
            break;
          case 'computer':
            writeJson(await fetchComputerDiagnostics());
            break;
          case 'audit':
            writeJson(await fetchAuditEvents(12));
            break;
          default:
            term.writeln(`\x1b[31mUnknown command: ${cmd}. Type "help" for real backend commands.\x1b[0m`);
        }
      } catch (err) {
        term.writeln(`\x1b[31mError: ${err instanceof Error ? err.message : String(err)}\x1b[0m`);
      }

      writePrompt(term);
    },
    [writePrompt],
  );

  useEffect(() => {
    let cancelled = false;
    let cleanup: (() => void) | null = null;

    const loadAndRun = async () => {
      // xterm.js + fit addon + CSS are heavy (~200 KiB raw): load them here so
      // they never join the startup bundle. The terminal only initializes when
      // the terminal tab is actually opened.
      const [xtermMod, fitMod] = await Promise.all([
        import('@xterm/xterm'),
        import('@xterm/addon-fit'),
      ]);
      await import('@xterm/xterm/css/xterm.css');

      if (cancelled) return;
      const Terminal = xtermMod.Terminal as typeof TerminalType;
      const FitAddon = fitMod.FitAddon as typeof FitAddonType;

      const host = hostRef.current;
      if (!host) return;

      const term = new Terminal({
        cursorBlink: true,
        fontFamily: '"JetBrains Mono", ui-monospace, monospace',
        fontSize: 12,
        lineHeight: 1.45,
        theme: {
          background: '#0E1315',
          foreground: '#F7F2E7',
          cursor: '#C5A46D',
          selectionBackground: 'rgba(197, 164, 109, 0.28)',
        },
        convertEol: true,
      });
      const fit = new FitAddon();
      term.loadAddon(fit);
      term.open(host);
      try {
        fit.fit();
      } catch {
        // Ignore fit before layout
      }

      termRef.current = term;
      fitRef.current = fit;

      term.writeln('\x1b[33mAYAT Runtime Terminal\x1b[0m · Connected to Express Gateway + Persistent Python Daemon');
      term.writeln('Type \x1b[32mhelp\x1b[0m to inspect available live runtime commands.');
      term.write('\x1b[33mayat>\x1b[0m ');

      const disposable = term.onData((data) => {
        if (data === '\r') {
          const cmd = inputBufferRef.current;
          inputBufferRef.current = '';
          term.writeln('');
          void runCommand(cmd);
        } else if (data === '\u007F') {
          if (inputBufferRef.current.length > 0) {
            inputBufferRef.current = inputBufferRef.current.slice(0, -1);
            term.write('\b \b');
          }
        } else if (data >= ' ') {
          inputBufferRef.current += data;
          term.write(data);
        }
      });

      const ro = new ResizeObserver(() => {
        try {
          fit.fit();
        } catch {
          // Ignore resize error
        }
      });
      ro.observe(host);

      cleanup = () => {
        cancelled = true;
        ro.disconnect();
        disposable.dispose();
        term.dispose();
        termRef.current = null;
        fitRef.current = null;
      };
    };

    void loadAndRun();
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [runCommand]);

  useEffect(() => {
    if (!tailEvents || !termRef.current) return;
    const term = termRef.current;
    const fresh = events
      .filter((e) => !seenEventsRef.current.has(e.eventId))
      .slice(0, 5)
      .reverse();
    if (fresh.length === 0) return;

    for (const ev of fresh) {
      seenEventsRef.current.add(ev.eventId);
      term.writeln(
        `\r\n\x1b[90m[${new Date(ev.timestamp).toLocaleTimeString()}]\x1b[0m \x1b[32m${ev.source}\x1b[0m · \x1b[33m${ev.type}\x1b[0m`,
      );
    }
    term.write(`\x1b[33mayat>\x1b[0m ${inputBufferRef.current}`);
  }, [events, tailEvents]);

  return (
    <Panel>
      <PanelHeader
        title={
          <span className="inline-flex items-center gap-2">
            <TerminalSquare className="h-4 w-4 text-gold-champagne" />
            <span>Runtime Console</span>
          </span>
        }
        subtitle="Interactive command shell wired directly to live Python daemon, SQLite, tools & audit stream"
        action={
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant={tailEvents ? 'primary' : 'outline'}
              onClick={() => setTailEvents((v) => !v)}
            >
              {tailEvents ? 'Live Event Tail: ON' : 'Live Event Tail: OFF'}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                void runCommand('health');
              }}
            >
              Run health
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                termRef.current?.clear();
                termRef.current?.write('\x1b[33mayat>\x1b[0m ');
              }}
            >
              <Eraser className="h-3.5 w-3.5" />
              <span>Clear</span>
            </Button>
          </div>
        }
      />
      <div className="p-2 bg-[#0E1315]">
        <div
          ref={hostRef}
          data-testid="ayat-xterm-container"
          className="w-full rounded-lg overflow-hidden"
          style={{ height }}
        />
      </div>
    </Panel>
  );
}

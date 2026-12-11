/**
 * AYAT Doctor CLI (`npm run ayat:doctor`)
 *
 * Diagnostics for Node, npm, cross-platform Python discovery, virtualenv & dependencies,
 * SQLite schema & integrity, 24+ environment variables (zero secrets printed),
 * persistent Python daemon health, and port availability.
 */

import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildEnvVariableReport, loadDynamicAppConfig } from '../src/lib/providerEngine.ts';
import { discoverPythonExecutable, PersistentPythonRuntime } from '../src/server/pythonRuntime.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function checkPortFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(false));
    srv.once('listening', () => {
      srv.close(() => resolve(true));
    });
    srv.listen(port, '127.0.0.1');
  });
}

async function main(): Promise<void> {
  console.log('====================================================');
  console.log('  AYAT DOCTOR — Full Runtime Diagnostic Check');
  console.log('====================================================');

  // 1. Node & npm
  let npmVersion = 'unavailable';
  try {
    npmVersion = execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['--version'], {
      encoding: 'utf8',
      timeout: 4000,
    }).trim();
  } catch {
    npmVersion = 'not found on PATH';
  }
  console.log(`[NODE]       Node ${process.version} | npm ${npmVersion} | platform=${process.platform} (${process.arch})`);

  // 2. Cross-platform Python discovery
  const py = discoverPythonExecutable(ROOT_DIR);
  if (py.found) {
    console.log(
      `[PYTHON]     OK — executable="${py.executable}${py.prefixArgs.length ? ' ' + py.prefixArgs.join(' ') : ''}" version=${py.version} venv=${py.venvActive ? py.venvPath || 'active' : 'system'}`,
    );
    console.log(
      `[PY DEPS]    sqlite3=${py.dependencies.sqlite3} fts5=${py.dependencies.fts5} fastapi=${py.dependencies.fastapi} uvicorn=${py.dependencies.uvicorn} sounddevice=${py.dependencies.sounddevice} pywinauto=${py.dependencies.pywinauto} playwright=${py.dependencies.playwright}`,
    );
  } else {
    console.log(`[PYTHON]     FAIL — ${py.failureReason}`);
  }

  // 3. Port check
  const port = Number(process.env.PORT || 3000);
  const portFree = await checkPortFree(port);
  console.log(
    `[PORT ${port}]  ${portFree ? 'AVAILABLE (no process listening)' : 'IN USE (dev server or another service is already bound)'}`,
  );

  // 4. Environment & Provider Configuration (zero raw secrets printed)
  const cfg = loadDynamicAppConfig(process.env);
  const envRows = buildEnvVariableReport(process.env, cfg);
  const configuredSecrets = envRows.filter((r) => r.kind === 'secret' && r.configured);
  console.log(
    `[CONFIG]     Assistant=${cfg.assistantName} | Owner=${cfg.ownerName} | DefaultLLM=${cfg.defaultLlmProvider}/${cfg.defaultLlmModel} | SpokenLock=${cfg.defaultLanguageMode}`,
  );
  console.log(
    `[SECRETS]    ${configuredSecrets.length} provider/integration keys configured in env: ${
      configuredSecrets.length > 0 ? configuredSecrets.map((r) => r.variable).join(', ') : 'none'
    }`,
  );
  console.log(`[ENV FILE]   .env present=${fs.existsSync(path.join(ROOT_DIR, '.env'))} | .env.example present=${fs.existsSync(path.join(ROOT_DIR, '.env.example'))}`);

  // 5. Persistent Python Daemon, SQLite v4 Schema & Security Posture Check
  if (py.found) {
    const rt = new PersistentPythonRuntime(ROOT_DIR);
    try {
      const health = await rt.request('health', {}, { timeoutMs: 8000 });
      const authHash = await rt.request<{ ok: boolean; claimed?: boolean }>('auth.get_hash', {}, { timeoutMs: 4000 });
      const st = rt.getStatus();
      const envPasscode = Boolean(process.env.AYAT_OWNER_PASSCODE?.trim());
      console.log(
        `[DAEMON]     OK — pid=${st.pid} schemaVersion=${String(health.schemaVersion)} counts=${JSON.stringify(health.counts ?? {})}`,
      );
      console.log(`[DATABASE]   path=${String(health.dbPath)} integrity=${String(health.dbIntegrity ?? 'ok')}`);
      console.log(
        `[SECURITY]   ownerAuth=${envPasscode || authHash.claimed ? 'ACTIVE' : 'UNCLAIMED_PREVIEW'} (envPasscode=${envPasscode}, dbClaimed=${Boolean(authHash.claimed)}) | sampleDataRemoved=${!fs.existsSync(path.join(ROOT_DIR, 'src/data/sampleStudioData.ts'))}`,
      );
    } catch (err) {
      console.log(`[DAEMON]     FAIL — ${err instanceof Error ? err.message : String(err)}`);
      process.exitCode = 1;
    } finally {
      await rt.shutdown();
    }
  } else {
    process.exitCode = 1;
  }

  console.log('====================================================');
}

void main();

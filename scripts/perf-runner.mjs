import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const PORT = Number(process.env.AYAT_PERF_PORT || 3299);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const REPORT_DIR = path.resolve(ROOT_DIR, '.perf-reports');
const LHCI_DIR = path.join(REPORT_DIR, 'lighthouse');
const GATEWAY_LOG = path.join(REPORT_DIR, 'gateway.log');

function resolvePythonBin() {
  if (process.env.AYAT_PYTHON) return process.env.AYAT_PYTHON;
  if (process.platform === 'win32') {
    const localPy = path.join(os.homedir(), '.local', 'bin', 'python.exe');
    if (fs.existsSync(localPy)) return localPy;
    return 'python.exe';
  }
  return 'python3';
}

function resolveLhciBin() {
  if (process.env.LHCI_BIN) return process.env.LHCI_BIN;
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    const globalLhci = path.join(appData, 'npm', 'lhci.cmd');
    if (fs.existsSync(globalLhci)) return globalLhci;
    return 'lhci.cmd';
  }
  return 'lhci';
}

function resolveK6Bin() {
  if (process.env.K6_BIN) return process.env.K6_BIN;
  if (process.platform === 'win32') {
    const localK6 = path.join(os.homedir(), '.local', 'bin', 'k6.exe');
    if (fs.existsSync(localK6)) return localK6;
    return 'k6.exe';
  }
  return 'k6';
}

function runCommand(cmd, args, envOverrides = {}) {
  return new Promise((resolve, reject) => {
    const useShell = process.platform === 'win32' && cmd.toLowerCase().endsWith('.cmd');
    const child = spawn(cmd, args, {
      cwd: ROOT_DIR,
      stdio: 'inherit',
      shell: useShell,
      env: { ...process.env, ...envOverrides },
    });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} ${args.join(' ')} exited with code ${code}`));
    });
  });
}

async function waitForReady(timeoutMs = 35_000) {
  const deadline = Date.now() + timeoutMs;
  let lastError = 'no response';
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE_URL}/api/health/ready`, {
        signal: AbortSignal.timeout(2000),
      });
      if (res.ok) {
        const body = await res.json();
        if (
          body?.ok === true &&
          body?.status === 'ready' &&
          body?.pythonRuntimeHealthy === true &&
          body?.dbIntegrity === 'ok'
        ) {
          return body;
        }
        lastError = `status=${body?.status} db=${body?.dbIntegrity} py=${body?.pythonRuntimeHealthy}`;
      } else {
        lastError = `HTTP ${res.status}`;
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`AYAT test gateway did not reach /api/health/ready within ${timeoutMs}ms (${lastError})`);
}

async function verifyStudioHtml() {
  const res = await fetch(`${BASE_URL}/`, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) {
    throw new Error(`Studio home page returned HTTP ${res.status}`);
  }
  const html = await res.text();
  if (!html.includes('<div id="root">') || !html.includes('AYAT')) {
    throw new Error('Studio home page HTML did not match built AYAT application');
  }
}

function killProcessTree(child) {
  if (!child || child.killed || child.exitCode !== null) return;
  try {
    if (process.platform === 'win32') {
      execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
        stdio: 'ignore',
      });
    } else {
      process.kill(-child.pid, 'SIGKILL');
    }
  } catch {
    try {
      child.kill('SIGKILL');
    } catch {
      // already exited
    }
  }
}

function summarizeLighthouse() {
  if (!fs.existsSync(LHCI_DIR)) return null;
  const lhrFiles = fs
    .readdirSync(LHCI_DIR)
    .filter((f) => f.endsWith('.report.json'))
    .sort();
  if (lhrFiles.length === 0) return null;

  const runs = lhrFiles.map((file) => {
    const lhr = JSON.parse(fs.readFileSync(path.join(LHCI_DIR, file), 'utf8'));
    const audits = lhr.audits || {};
    const resourceItems = audits['resource-summary']?.details?.items || [];
    const scriptRow = resourceItems.find((i) => i.resourceType === 'script');
    const networkItems = audits['network-requests']?.details?.items || [];
    const apiRequests = networkItems.filter((i) => String(i.url || '').includes('/api/'));
    const scriptUrls = networkItems
      .filter((i) => i.resourceType === 'Script')
      .map((i) => String(i.url || '').split('/').pop());

    return {
      file,
      performanceScore: lhr.categories?.performance?.score ?? null,
      tbtMs: audits['total-blocking-time']?.numericValue ?? null,
      fcpMs: audits['first-contentful-paint']?.numericValue ?? null,
      lcpMs: audits['largest-contentful-paint']?.numericValue ?? null,
      scriptTransferBytes: scriptRow?.transferSize ?? null,
      scriptResourceCount: scriptRow?.requestCount ?? null,
      apiRequestCount: apiRequests.length,
      apiUrls: apiRequests.map((i) => new URL(i.url).pathname + new URL(i.url).search),
      scriptUrls,
    };
  });

  const avg = (arr) =>
    arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 100) / 100 : null;

  const summary = {
    runsCount: runs.length,
    avgPerformanceScore: avg(runs.map((r) => r.performanceScore).filter((v) => v !== null)),
    avgTbtMs: avg(runs.map((r) => r.tbtMs).filter((v) => v !== null)),
    avgFcpMs: avg(runs.map((r) => r.fcpMs).filter((v) => v !== null)),
    avgLcpMs: avg(runs.map((r) => r.lcpMs).filter((v) => v !== null)),
    avgScriptTransferBytes: avg(runs.map((r) => r.scriptTransferBytes).filter((v) => v !== null)),
    avgApiRequestCount: avg(runs.map((r) => r.apiRequestCount)),
    runs,
  };

  fs.writeFileSync(
    path.join(REPORT_DIR, 'lighthouse-summary.json'),
    JSON.stringify(summary, null, 2),
  );
  return summary;
}

async function main() {
  const mode = process.argv[2] || 'all';
  const startupProfile = process.env.AYAT_STARTUP_PROFILE || 'optimized';
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ayat-perf-'));
  const dataDir = path.join(tempRoot, 'data');
  const dbPath = path.join(dataDir, 'ayat.sqlite3');
  const backupDir = path.join(dataDir, 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  fs.mkdirSync(LHCI_DIR, { recursive: true });

  // Clean previous report JSON/HTML files so summary only reflects this run
  for (const f of fs.readdirSync(LHCI_DIR)) {
    if (f.endsWith('.report.json') || f.endsWith('.report.html')) {
      fs.unlinkSync(path.join(LHCI_DIR, f));
    }
  }

  const logStream = fs.createWriteStream(GATEWAY_LOG, { flags: 'w' });
  const pythonBin = resolvePythonBin();
  console.log(`[perf] Starting AYAT gateway on ${BASE_URL} (temp DB: ${dbPath}, python: ${pythonBin})`);

  const gateway = spawn('node', ['--import', 'tsx', 'server.ts'], {
    cwd: ROOT_DIR,
    detached: process.platform !== 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      PORT: String(PORT),
      NODE_ENV: 'production',
      AYAT_LOOPBACK_ONLY: '1',
      AYAT_TLS: 'off',
      AYAT_LOCAL_ONLY_MODE: 'true',
      AYAT_PYTHON: pythonBin,
      AYAT_DATA_DIR: dataDir,
      AYAT_DB_PATH: dbPath,
      AYAT_BACKUP_DIR: backupDir,
    },
  });

  gateway.stdout.pipe(logStream);
  gateway.stderr.pipe(logStream);

  try {
    const readyPayload = await waitForReady();
    console.log('[perf] /api/health/ready:', JSON.stringify(readyPayload));
    await verifyStudioHtml();
    console.log('[perf] Studio HTML verified on', BASE_URL);

    if (mode === 'all' || mode === 'lhci') {
      const lhciBin = resolveLhciBin();
      console.log(`[perf] Running Lighthouse CI (${lhciBin})...`);
      await runCommand(lhciBin, ['autorun', '--config=perf/lighthouserc.cjs'], {
        AYAT_PERF_URL: `${BASE_URL}/`,
      });
      const lhSummary = summarizeLighthouse();
      console.log('[perf] Lighthouse summary:', JSON.stringify({
        runsCount: lhSummary?.runsCount,
        avgPerformanceScore: lhSummary?.avgPerformanceScore,
        avgTbtMs: lhSummary?.avgTbtMs,
        avgScriptTransferBytes: lhSummary?.avgScriptTransferBytes,
        avgApiRequestCount: lhSummary?.avgApiRequestCount,
      }));
    }

    if (mode === 'all' || mode === 'k6') {
      const k6Bin = resolveK6Bin();
      const k6SummaryPath = path.join(REPORT_DIR, 'k6-summary.json');
      console.log(`[perf] Running k6 (${k6Bin}, profile=${startupProfile})...`);
      await runCommand(
        k6Bin,
        ['run', '--summary-export', k6SummaryPath, 'perf/k6-benchmark.js'],
        {
          AYAT_BASE_URL: BASE_URL,
          AYAT_STARTUP_PROFILE: startupProfile,
        },
      );
    }
  } catch (err) {
    console.error('[perf] FAILED:', err);
    if (fs.existsSync(GATEWAY_LOG)) {
      const tail = fs.readFileSync(GATEWAY_LOG, 'utf8').split('\n').slice(-40).join('\n');
      console.error('[perf] Gateway log tail:\n' + tail);
    }
    process.exitCode = 1;
  } finally {
    killProcessTree(gateway);
    logStream.end();
    await new Promise((r) => setTimeout(r, 250));
    try {
      fs.rmSync(tempRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      // Ignore transient Windows file lock on temp DB cleanup
    }
    console.log('[perf] Stopped AYAT test gateway and cleaned temp SQLite DB.');
  }
}

main();

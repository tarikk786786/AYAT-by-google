import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend } from 'k6/metrics';

const BASE_URL = (__ENV.AYAT_BASE_URL || 'http://127.0.0.1:3299').replace(/\/$/, '');
const STARTUP_PROFILE = __ENV.AYAT_STARTUP_PROFILE || 'optimized';
const ENABLE_CONCURRENCY = __ENV.AYAT_ENABLE_CONCURRENCY === '1';

const dashboardBurstDuration = new Trend('dashboard_burst_duration', true);

const BASELINE_STARTUP_REQUESTS = [
  { method: 'GET', path: '/api/memory?q=', name: 'memory' },
  { method: 'GET', path: '/api/tasks', name: 'tasks' },
  { method: 'GET', path: '/api/schedules', name: 'schedules' },
  { method: 'GET', path: '/api/backups', name: 'backups' },
  { method: 'GET', path: '/api/tools', name: 'tools' },
  { method: 'GET', path: '/api/tools/history?limit=30', name: 'tools_history' },
  { method: 'GET', path: '/api/mcp/servers', name: 'mcp_servers' },
  { method: 'GET', path: '/api/audit?limit=120', name: 'audit' },
  { method: 'GET', path: '/api/conversation/history?sessionId=primary', name: 'conversation_history' },
  { method: 'GET', path: '/api/runtime/capabilities', name: 'runtime_capabilities' },
  { method: 'GET', path: '/api/system/metrics', name: 'system_metrics' },
  { method: 'GET', path: '/api/integrations', name: 'integrations' },
  { method: 'GET', path: '/api/health', name: 'health' },
  { method: 'GET', path: '/api/worker/status', name: 'worker_status' },
  { method: 'GET', path: '/api/voice/status', name: 'voice_status' },
  { method: 'GET', path: '/api/computer/diagnostics', name: 'computer_diagnostics' },
  { method: 'GET', path: '/api/computer_control/diagnostics', name: 'computer_control_diagnostics' },
  { method: 'POST', path: '/api/computer_control/list_windows', name: 'computer_control_list_windows', body: '{}' },
  { method: 'GET', path: '/api/approvals', name: 'approvals' },
  { method: 'GET', path: '/api/companion/state', name: 'companion_state' },
  { method: 'GET', path: '/api/companion/profiles', name: 'companion_profiles' },
  { method: 'GET', path: '/api/auth/status', name: 'auth_status' },
  { method: 'GET', path: '/api/control-plane/status', name: 'control_plane_status' },
  { method: 'POST', path: '/api/companion/greeting', name: 'companion_greeting', body: JSON.stringify({ language: 'hinglish' }) },
  { method: 'GET', path: '/api/gateway/health', name: 'gateway_health' },
  { method: 'GET', path: '/api/config/runtime', name: 'config_runtime' },
  { method: 'GET', path: '/api/providers', name: 'providers' },
];

const OPTIMIZED_STARTUP_REQUESTS = [
  { method: 'GET', path: '/api/auth/status', name: 'auth_status' },
  { method: 'GET', path: '/api/health', name: 'health' },
  { method: 'GET', path: '/api/gateway/health', name: 'gateway_health' },
  { method: 'GET', path: '/api/config/runtime', name: 'config_runtime' },
  { method: 'GET', path: '/api/providers', name: 'providers' },
  { method: 'GET', path: '/api/conversation/history?sessionId=primary', name: 'conversation_history' },
  { method: 'GET', path: '/api/voice/status', name: 'voice_status' },
  { method: 'GET', path: '/api/companion/state', name: 'companion_state' },
  { method: 'GET', path: '/api/control-plane/status', name: 'control_plane_status' },
  { method: 'GET', path: '/api/approvals', name: 'approvals' },
  { method: 'POST', path: '/api/companion/greeting', name: 'companion_greeting', body: JSON.stringify({ language: 'hinglish' }) },
  { method: 'GET', path: '/api/phases', name: 'phases' },
];

const scenarios = {
  readiness: {
    executor: 'shared-iterations',
    vus: 1,
    iterations: 5,
    startTime: '0s',
    exec: 'runReadiness',
    tags: { scenario: 'readiness' },
  },
  memory_search: {
    executor: 'shared-iterations',
    vus: 1,
    iterations: 10,
    startTime: '1s',
    exec: 'runMemorySearch',
    tags: { scenario: 'memory_search' },
  },
  dashboard_startup: {
    executor: 'shared-iterations',
    vus: 1,
    iterations: 3,
    startTime: '3s',
    exec: 'runDashboardStartup',
    tags: { scenario: 'dashboard_startup' },
  },
};

if (ENABLE_CONCURRENCY) {
  scenarios.concurrency = {
    executor: 'constant-vus',
    vus: 4,
    duration: '5s',
    startTime: '8s',
    exec: 'runMemorySearch',
    tags: { scenario: 'concurrency' },
  };
}

export const options = {
  scenarios,
  thresholds: {
    checks: ['rate==1.0'],
    http_req_failed: ['rate<0.01'],
    'http_req_duration{scenario:readiness}': [
      `p(95)<${Number(__ENV.AYAT_K6_READINESS_P95_MS || 500)}`,
    ],
    'http_req_duration{scenario:memory_search}': [
      `p(95)<${Number(__ENV.AYAT_K6_MEMORY_P95_MS || 500)}`,
    ],
    dashboard_burst_duration: [
      `p(95)<${Number(__ENV.AYAT_K6_BURST_P95_MS || 1500)}`,
    ],
  },
};

export function setup() {
  const seedToken = `k6-seed-${Date.now()}`;
  const res = http.post(
    `${BASE_URL}/api/memory/store`,
    JSON.stringify({
      category: 'fact',
      summary: `AYAT performance benchmark memory record ${seedToken}`,
      provenance: 'k6-benchmark',
      confidence: 0.99,
    }),
    {
      headers: {
        'Content-Type': 'application/json',
        Origin: BASE_URL,
      },
      tags: { scenario: 'setup', endpoint: 'memory_store' },
    },
  );

  const ok = check(res, {
    'setup memory seed status 201': (r) => r.status === 201,
    'setup memory seed ok': (r) => {
      try {
        return r.json('ok') === true;
      } catch {
        return false;
      }
    },
  });

  if (!ok) {
    throw new Error(`Failed to seed memory record: HTTP ${res.status} ${res.body}`);
  }

  return { seedToken };
}

export function runReadiness() {
  const res = http.get(`${BASE_URL}/api/health/ready`, {
    tags: { scenario: 'readiness', endpoint: 'health_ready' },
  });

  check(res, {
    'readiness status 200': (r) => r.status === 200,
    'readiness payload ok & ready': (r) => {
      try {
        const body = r.json();
        return (
          body.ok === true &&
          body.status === 'ready' &&
          body.pythonRuntimeHealthy === true &&
          body.dbIntegrity === 'ok'
        );
      } catch {
        return false;
      }
    },
  });
  sleep(0.1);
}

export function runMemorySearch(data) {
  const res = http.get(
    `${BASE_URL}/api/memory?q=${encodeURIComponent(data.seedToken)}`,
    {
      tags: { scenario: 'memory_search', endpoint: 'memory_search' },
    },
  );

  check(res, {
    'memory search status 200': (r) => r.status === 200,
    'memory search returns seeded record': (r) => {
      try {
        const body = r.json();
        return (
          body.ok === true &&
          Array.isArray(body.records) &&
          body.records.some((rec) =>
            String(rec.summary || '').includes(data.seedToken),
          )
        );
      } catch {
        return false;
      }
    },
  });
  sleep(0.1);
}

export function runDashboardStartup() {
  const defs =
    STARTUP_PROFILE === 'optimized'
      ? OPTIMIZED_STARTUP_REQUESTS
      : BASELINE_STARTUP_REQUESTS;

  const batchReqs = defs.map((d) => ({
    method: d.method,
    url: `${BASE_URL}${d.path}`,
    body: d.body ?? null,
    params: {
      headers: {
        'Content-Type': 'application/json',
        Origin: BASE_URL,
      },
      tags: {
        scenario: 'dashboard_startup',
        endpoint: d.name,
      },
    },
  }));

  const start = Date.now();
  const responses = http.batch(batchReqs);
  dashboardBurstDuration.add(Date.now() - start);

  for (let i = 0; i < responses.length; i += 1) {
    const r = responses[i];
    const ep = defs[i].name;
    check(r, {
      [`startup ${ep} status 200`]: (resp) => resp.status === 200,
    });
  }
  sleep(0.2);
}

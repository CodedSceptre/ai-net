#!/usr/bin/env node
/**
 * ai-net staging smoke tests
 *
 * Usage:
 *   STAGING_URL=https://staging.example.com node smoke.mjs
 *
 * Exits 0 on pass, 1 on any failure. Target runtime: < 2 min.
 * Zero external dependencies — uses Node.js built-in fetch (Node >= 18).
 */

const BASE_URL = process.env.STAGING_URL ?? 'http://localhost:3000';
const TIMEOUT_MS = 15_000;

// ── Helpers ───────────────────────────────────────────────────────────────────

function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), TIMEOUT_MS);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(id));
}

async function runTest(name, fn) {
  const start = Date.now();
  try {
    await fn();
    return { name, passed: true, durationMs: Date.now() - start };
  } catch (err) {
    return {
      name,
      passed: false,
      durationMs: Date.now() - start,
      error: err?.message ?? String(err),
    };
  }
}

// ── Test definitions ──────────────────────────────────────────────────────────

/**
 * Verifies the backend health endpoint returns HTTP 200 with a JSON body.
 * A non-200 or non-JSON response means the service is down or misconfigured.
 */
async function testHealthCheck() {
  const res = await fetchWithTimeout(`${BASE_URL}/health`);
  if (res.status !== 200) throw new Error(`/health returned ${res.status}, expected 200`);
  const body = await res.json();
  if (typeof body !== 'object' || body === null) {
    throw new Error('Health response body is not a JSON object');
  }
}

/**
 * Verifies the agents list endpoint is reachable and returns valid JSON.
 * Accepts both array and object shapes to tolerate paginated vs flat responses.
 */
async function testAgentList() {
  const res = await fetchWithTimeout(`${BASE_URL}/api/agents`);
  if (res.status !== 200) throw new Error(`/api/agents returned ${res.status}, expected 200`);
  const body = await res.json();
  if (typeof body !== 'object' && !Array.isArray(body)) {
    throw new Error('Agents response is not valid JSON (expected object or array)');
  }
}

/**
 * Submits a clearly-labelled mock task and verifies the server handles the
 * request without a 5xx error. The server may legitimately reject the payload
 * with 400/401/422 (validation); that is acceptable — we are only confirming
 * the task-submission path is functional, not that the task executes.
 */
async function testTaskSubmission() {
  const res = await fetchWithTimeout(`${BASE_URL}/api/tasks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      agentId: 'smoke-test-agent-id',
      prompt: 'smoke-test: please ignore this task',
      walletAddress: 'GDSMOKE000000000000000000000000000000000000000000000000',
    }),
  });
  if (res.status >= 500) {
    throw new Error(`POST /api/tasks returned server error ${res.status}`);
  }
}

/**
 * Probes the wallet-connect challenge endpoint that starts the Stellar wallet
 * authentication flow.  A 404 means the route is not yet wired in staging —
 * still acceptable.  Anything >= 500 indicates a broken server.
 */
async function testWalletConnectFlow() {
  const res = await fetchWithTimeout(`${BASE_URL}/api/auth/challenge`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      walletAddress: 'GDSMOKE000000000000000000000000000000000000000000000000',
    }),
  });
  if (res.status >= 500) {
    throw new Error(`POST /api/auth/challenge returned server error ${res.status}`);
  }
}

// ── Runner ────────────────────────────────────────────────────────────────────

const suiteStart = Date.now();

console.log(`\n🔍  ai-net staging smoke tests`);
console.log(`    Backend: ${BASE_URL}\n`);

// All four tests run concurrently; worst-case wall time is one TIMEOUT_MS.
const results = await Promise.all([
  runTest('health-check',         testHealthCheck),
  runTest('agent-list',           testAgentList),
  runTest('task-submission-mock', testTaskSubmission),
  runTest('wallet-connect-flow',  testWalletConnectFlow),
]);

let failures = 0;
for (const r of results) {
  const icon = r.passed ? '✅' : '❌';
  console.log(`  ${icon}  ${r.name}  (${r.durationMs}ms)`);
  if (!r.passed) {
    console.log(`       → ${r.error}`);
    failures++;
  }
}

const elapsedMs = Date.now() - suiteStart;
const passed = results.length - failures;
console.log(`\n  ${passed} passed, ${failures} failed — ${elapsedMs}ms total\n`);

if (failures > 0) process.exit(1);

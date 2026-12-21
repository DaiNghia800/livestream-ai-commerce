// k6 load test for Commerce running locally (M11.2). Thresholds are fixed in
// docs/10-test-plan/TEST_PLAN.md section 6 and were committed before the first run;
// do not edit them after seeing results.
//
// Run (Commerce on the host with perf/no-aws.cjs, k6 in Docker):
//   docker run --rm -i -v "<repo>/services/commerce/perf/k6:/scripts" \
//     -e BASE_URL=http://host.docker.internal:8010 -e LIVESTREAM_ID=<uuid> -e MERCHANT_ID=<uuid> \
//     grafana/k6 run /scripts/livestream-load.js
//
// The summary is written by handleSummary() below to SUMMARY_OUT (default
// /scripts/out/summary.json). Do NOT add --summary-export: that legacy export copies
// setup_data (the Bearer token) verbatim, which is how D-25 leaked two JWTs.
//
// Scenarios run one after another so each endpoint is measured on its own:
//   products_read  GET  /api/livestreams/:id/products   20 VU, 2 min
//   comments_read  GET  /api/livestreams/:id/comments   20 VU, 2 min
//   comments_write POST /api/livestreams/:id/comments   20 VU, 2 min (Bearer token)
import http from "k6/http";
import { check, fail } from "k6";

// D-25: anything shaped like a JWT (header.payload.signature, base64url, header starts "eyJ").
const JWT_PATTERN = /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/;

const BASE = (__ENV.BASE_URL || "http://host.docker.internal:8010") + "/api";
const LIVESTREAM_ID = __ENV.LIVESTREAM_ID;
const MERCHANT_ID = __ENV.MERCHANT_ID;
const VUS = Number(__ENV.VUS || 20);
const DURATION = __ENV.DURATION || "2m";
const GAP = __ENV.GAP || "10s";

function minutes(d) {
  const m = /^(\d+)(s|m)$/.exec(d);
  return m[2] === "m" ? Number(m[1]) * 60 : Number(m[1]);
}
const step = minutes(DURATION) + minutes(GAP);

export const options = {
  scenarios: {
    products_read: { executor: "constant-vus", exec: "readProducts", vus: VUS, duration: DURATION, startTime: "0s", tags: { endpoint: "products_read" } },
    comments_read: { executor: "constant-vus", exec: "readComments", vus: VUS, duration: DURATION, startTime: `${step}s`, tags: { endpoint: "comments_read" } },
    comments_write: { executor: "constant-vus", exec: "writeComment", vus: VUS, duration: DURATION, startTime: `${2 * step}s`, tags: { endpoint: "comments_write" } },
  },
  // TEST_PLAN section 6 (M11.2): every endpoint must meet both thresholds.
  thresholds: {
    "http_req_failed{endpoint:products_read}": ["rate<0.01"],
    "http_req_duration{endpoint:products_read}": ["p(95)<500"],
    "http_req_failed{endpoint:comments_read}": ["rate<0.01"],
    "http_req_duration{endpoint:comments_read}": ["p(95)<500"],
    "http_req_failed{endpoint:comments_write}": ["rate<0.01"],
    "http_req_duration{endpoint:comments_write}": ["p(95)<500"],
    "checks{endpoint:comments_write}": ["rate>0.99"],
  },
  summaryTrendStats: ["avg", "min", "med", "p(90)", "p(95)", "p(99)", "max"],
};

const JSON_HEADERS = { "Content-Type": "application/json" };

export function setup() {
  if (!LIVESTREAM_ID || !MERCHANT_ID) fail("LIVESTREAM_ID and MERCHANT_ID are required");

  // Comments are rejected unless the session is live; otherwise k6 would only measure the error path.
  const status = http.patch(`${BASE}/livestreams/${LIVESTREAM_ID}/status`, JSON.stringify({ status: "live" }),
    { headers: { ...JSON_HEADERS, "X-Merchant-Id": MERCHANT_ID }, tags: { endpoint: "setup" } });
  const current = http.get(`${BASE}/livestreams/${LIVESTREAM_ID}`, { headers: { "X-Merchant-Id": MERCHANT_ID }, tags: { endpoint: "setup" } });
  const body = current.json();
  const live = (body.data || body).status === "live";
  if (!live) fail(`session is not live (PATCH ${status.status}, GET ${current.status}): ${current.body}`);

  const email = `k6-${Date.now()}@perf.local`;
  const reg = http.post(`${BASE}/auth/register`, JSON.stringify({ full_name: "K6 Perf", email, password: "password123" }),
    { headers: JSON_HEADERS, tags: { endpoint: "setup" } });
  if (reg.status !== 201) fail(`register failed: ${reg.status} ${reg.body}`);
  const login = http.post(`${BASE}/auth/login`, JSON.stringify({ email, password: "password123" }),
    { headers: JSON_HEADERS, tags: { endpoint: "setup" } });
  if (login.status !== 200) fail(`login failed: ${login.status} ${login.body}`);
  const user = login.json().user;
  return { token: login.json().access_token, userId: String(user.id), username: user.full_name };
}

export function readProducts() {
  const res = http.get(`${BASE}/livestreams/${LIVESTREAM_ID}/products`);
  check(res, { "products 200": (r) => r.status === 200 });
}

export function readComments() {
  const res = http.get(`${BASE}/livestreams/${LIVESTREAM_ID}/comments?limit=50`);
  check(res, { "comments 200": (r) => r.status === 200 });
}

export function writeComment(data) {
  // Content differs on every iteration so the 2 s duplicate_flood filter never applies.
  const content = `Chốt AO-SM-LUA ${(__ITER % 3) + 1} cái (vu ${__VU} lượt ${__ITER})`;
  const res = http.post(`${BASE}/livestreams/${LIVESTREAM_ID}/comments`,
    JSON.stringify({ userId: data.userId, username: data.username, content, role: "buyer", skipIvsBroadcast: true }),
    { headers: { ...JSON_HEADERS, Authorization: `Bearer ${data.token}` } });
  check(res, { "comment 201": (r) => r.status === 201 });
}

// D-25: the summary is test evidence that gets committed, so it must never carry credentials.
// setup_data holds the Bearer token from setup(); drop it entirely, then refuse to write the
// file if anything token-shaped is still left (a new metric tag, a URL with ?token=, ...).
export function handleSummary(data) {
  const { setup_data: _dropped, ...safe } = data;
  const json = JSON.stringify(safe, null, 4);
  const out = __ENV.SUMMARY_OUT || "/scripts/out/summary.json";
  if (JWT_PATTERN.test(json)) {
    return { stdout: `D-25 guard: summary still contains a JWT-shaped string; ${out} NOT written.\n` };
  }
  const lines = Object.entries(safe.metrics || {})
    .filter(([, m]) => m.thresholds)
    .flatMap(([name, m]) => Object.entries(m.thresholds).map(([rule, t]) => `${t.ok ? "PASS" : "FAIL"}  ${name}  ${rule}`));
  return { [out]: json, stdout: `${lines.join("\n")}\nsummary (setup_data removed): ${out}\n` };
}

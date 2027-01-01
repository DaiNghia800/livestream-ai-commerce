// Load test luồng mua hàng: bình luận -> đơn nháp -> mở link ->
// báo giá ship -> xác nhận -> tạo link thanh toán -> cổng báo tiền về.
//
// Mỗi vòng lặp của một VU là một người mua mới (customerId mới), nên
// không vướng luật giới hạn số lượng mỗi khách. Tồn kho seed rất lớn
// nên không đơn nào hết hàng: bài này đo tốc độ, không đo luật.
//
//   cd tools/load && k6 run -e VUS=50 order-flow.js
//
// Chạy từ trong tools/load: kết quả ghi vào results/ theo thư mục hiện
// tại. Cách chạy đầy đủ ở README.md cùng thư mục.
//
// Biến môi trường:
//   BASE_URL     mặc định http://localhost:8100
//   VUS          số người dùng ảo lúc đỉnh (mặc định 50)
//   HOLD         thời gian giữ ở đỉnh (mặc định 60s)
//   THINK        giây nghỉ giữa hai bước của một người (mặc định 1)
//   MOCK_SECRET  khoá ký IPN của cổng mock (mặc định giống config)
//   RESULT_NAME  tên file kết quả trong results/ (mặc định vus-<VUS>)

import http from "k6/http";
import crypto from "k6/crypto";
import { check, fail, sleep } from "k6";
import { Counter } from "k6/metrics";

const BASE = (__ENV.BASE_URL || "http://localhost:8100") + "/api";
const VUS = parseInt(__ENV.VUS || "50", 10);
const HOLD = __ENV.HOLD || "60s";
const THINK = parseFloat(__ENV.THINK || "1");
const MOCK_SECRET = __ENV.MOCK_SECRET || "sandbox-only-secret";
const SEED = JSON.parse(open("./.seed.json"));

const STEPS = ["comment", "draft", "open", "quote", "confirm", "checkout", "ipn"];
const journeysCompleted = new Counter("journeys_completed");
const journeysFailed = new Counter("journeys_failed");

export const options = {
  scenarios: {
    buyers: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "30s", target: VUS },
        { duration: HOLD, target: VUS },
        { duration: "10s", target: 0 },
      ],
      gracefulRampDown: "30s",
    },
  },
  // Ngưỡng chỉ để in số theo từng bước trong bản tóm tắt; không
  // dùng để đánh trượt bài chạy.
  thresholds: Object.fromEntries(
    STEPS.map((s) => [`http_req_duration{step:${s}}`, ["p(95)>=0"]])
  ),
  summaryTrendStats: ["avg", "med", "p(90)", "p(95)", "p(99)", "max"],
};

const JSON_HEADERS = { "Content-Type": "application/json" };

function post(path, body, step, headers = {}) {
  return http.post(`${BASE}${path}`, JSON.stringify(body), {
    headers: { ...JSON_HEADERS, ...headers },
    tags: { step },
  });
}

export function setup() {
  const wards = http.get(
    `${BASE}/shipments/wards-current?province=${encodeURIComponent("Khánh Hòa")}`
  );
  const ward = wards.json("items.0");
  if (!ward) fail(`không lấy được phường: ${wards.status} ${wards.body}`);

  // Bình luận cần đăng nhập. Đăng ký sẵn một nhóm tài khoản rồi các
  // VU dùng chung; đăng ký (bcrypt) không phải thứ cần đo ở đây.
  const tokens = [];
  for (let i = 0; i < Math.min(VUS, 50); i++) {
    const res = post(
      "/auth/register",
      {
        full_name: `Load buyer ${i}`,
        email: `load-${Date.now()}-${i}@example.com`,
        password: "load-test-password",
      },
      "setup"
    );
    const token = res.json("access_token");
    if (!token) fail(`đăng ký thất bại: ${res.status} ${res.body}`);
    tokens.push(token);
  }
  return { wardCode: ward.code, tokens };
}

function uuid() {
  const b = crypto.randomBytes(16);
  const v = new Uint8Array(b);
  v[6] = (v[6] & 0x0f) | 0x40;
  v[8] = (v[8] & 0x3f) | 0x80;
  const h = Array.from(v, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function ok(res, step, expected) {
  const passed = check(res, { [`${step} ${expected}`]: (r) => r.status === expected });
  if (!passed) {
    journeysFailed.add(1, { step });
    console.warn(`${step} -> ${res.status} ${String(res.body).slice(0, 200)}`);
  }
  return passed;
}

export default function (data) {
  const token = data.tokens[(__VU - 1) % data.tokens.length];
  const customerId = uuid();

  // 1. Người xem bình luận chốt đơn.
  const comment = post(
    `/livestreams/${SEED.livestreamId}/comments`,
    {
      userId: customerId,
      username: "Load buyer",
      content: "chốt 1 áo M",
      role: "buyer",
      skipIvsBroadcast: true,
    },
    "comment",
    { Authorization: `Bearer ${token}` }
  );
  if (!ok(comment, "comment", 201)) return;
  sleep(THINK);

  // 2. Tạo đơn nháp (đúng lời gọi mà kết quả AI / nút mua tạo ra).
  const draft = post(
    "/orders/draft",
    {
      customerId,
      merchantId: SEED.merchantId,
      livestreamId: SEED.livestreamId,
      source: "BUTTON",
      lines: [{ skuId: SEED.skuId, quantity: 1 }],
    },
    "draft",
    { "Idempotency-Key": uuid() }
  );
  if (!ok(draft, "draft", 201)) return;
  const confirmToken = draft.json("confirmToken");
  sleep(THINK);

  // 3. Khách mở link xác nhận.
  const opened = http.get(`${BASE}/orders/confirm/${confirmToken}`, { tags: { step: "open" } });
  if (!ok(opened, "open", 200)) return;
  sleep(THINK);

  // 4. Báo giá vận chuyển cho địa chỉ đã chọn.
  const address = {
    recipientName: "Khách load test",
    recipientPhone: "0989541246",
    provinceName: "Khánh Hòa",
    wardCode: data.wardCode,
    streetLine: "88 Trần Phú",
  };
  const quote = post(
    `/orders/confirm/${confirmToken}/shipping-options`,
    {
      provinceName: address.provinceName,
      wardCode: address.wardCode,
      streetLine: address.streetLine,
      paymentMethod: "ONLINE",
    },
    "quote"
  );
  if (!ok(quote, "quote", 200)) return;
  const option = quote.json("items.0");
  sleep(THINK);

  // 5. Xác nhận kèm phương án ship, trả trước.
  const confirm = post(
    `/orders/confirm/${confirmToken}`,
    {
      ...address,
      paymentMethod: "ONLINE",
      shippingOption: { carrier: option.carrier, serviceCode: option.serviceCode, fee: option.fee },
    },
    "confirm"
  );
  if (!ok(confirm, "confirm", 200)) return;
  sleep(THINK);

  // 6. Lấy link thanh toán của cổng mock.
  const checkout = post(
    `/payments/customer/confirm/${confirmToken}/checkout`,
    { gateway: "mock" },
    "checkout"
  );
  if (!ok(checkout, "checkout", 201)) return;
  const payUrl = String(checkout.json("payUrl"));
  const txnRef = decodeURIComponent((/[?&]txnRef=([^&]+)/.exec(payUrl) || [])[1] || "");
  const amount = decodeURIComponent((/[?&]amount=([^&]+)/.exec(payUrl) || [])[1] || "");
  sleep(THINK);

  // 7. Cổng báo tiền về, ký đúng như cổng mock ký.
  const fields = { txnRef, amount, providerTxnId: `LOAD-${uuid()}`, resultCode: "00" };
  const signature = crypto.hmac(
    "sha256",
    MOCK_SECRET,
    `${fields.txnRef}|${fields.amount}|${fields.providerTxnId}|${fields.resultCode}`,
    "hex"
  );
  const ipn = post("/payments/mock/ipn", { ...fields, signature }, "ipn");
  if (!ok(ipn, "ipn", 200)) return;

  journeysCompleted.add(1);
  sleep(THINK);
}

export function handleSummary(data) {
  const name = __ENV.RESULT_NAME || `vus-${VUS}`;
  return {
    stdout: textSummary(data),
    [`results/${name}.json`]: JSON.stringify(data, null, 2),
  };
}

// Tóm tắt gọn: số chung và p95 theo từng bước.
function textSummary(data) {
  const m = data.metrics;
  const get = (k, f) => (m[k] && m[k].values[f] !== undefined ? m[k].values[f] : 0);
  const lines = [
    `VUs đỉnh: ${VUS}`,
    `Requests: ${get("http_reqs", "count")}  (${get("http_reqs", "rate").toFixed(1)} req/s)`,
    `Lỗi HTTP: ${(get("http_req_failed", "rate") * 100).toFixed(2)}%`,
    `Duration p95: ${get("http_req_duration", "p(95)").toFixed(0)} ms  p99: ${get("http_req_duration", "p(99)").toFixed(0)} ms`,
    `Hành trình xong: ${get("journeys_completed", "count")}  hỏng: ${get("journeys_failed", "count")}`,
    "",
    "Bước       p50(ms)  p95(ms)  p99(ms)  max(ms)",
  ];
  for (const s of STEPS) {
    const k = `http_req_duration{step:${s}}`;
    if (!m[k]) continue;
    const v = m[k].values;
    lines.push(
      `${s.padEnd(10)} ${String(Math.round(v.med)).padStart(7)}  ${String(Math.round(v["p(95)"])).padStart(7)}  ${String(Math.round(v["p(99)"])).padStart(7)}  ${String(Math.round(v.max)).padStart(7)}`
    );
  }
  return lines.join("\n") + "\n";
}

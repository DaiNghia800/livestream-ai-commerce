/**
 * Cross-service integration test (M11.3): real AI Worker output → both Commerce
 * consumers → real Postgres (commerce_test_db).
 *
 * The JSON files in tests/fixtures/ai-worker-golden are written by
 * services/ai-worker/scripts/generate_golden.py from process_comment_event(use_ai=False)
 * wrapped in the exact `ai-worker.intent-result` v1 envelope the Lambda publishes.
 * services/ai-worker/tests/test_golden_files.py fails if the worker output drifts
 * from these files.
 *
 * Business rule checked for every case: only the valid purchase creates an order;
 * every clarification / no-purchase result creates none. The test only replaces the
 * opaque IDs (session, customer, comment, event) with fresh ones so cases and runs do
 * not collide; intent and content are used exactly as the worker produced them.
 */
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { config } from "../../../src/config.js";
import { AiResultProcessor } from "../../../src/modules/order/jobs/consume-ai-results.job.js";
import { AiResultsConsumerJob } from "../../../src/modules/order/jobs/ai-results-consumer.job.js";
import { createDraftOrderService } from "../../../src/modules/order/services/draft-order.factory.js";
import { PurchaseRequestService } from "../../../src/modules/order/services/purchase-request.service.js";
import type { IIvsChatService } from "../../../src/shared/ivs/ivs-chat.service.js";
import { createLivestream } from "../../helpers/catalog.helper.js";

const GOLDEN_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../fixtures/ai-worker-golden");

interface Golden {
  case: string;
  expected_commerce_outcome: "order" | "no_order";
  message: Record<string, unknown> & { content: string; intent: { decision: string; product_code: string | null } };
}

const goldens: Golden[] = fs.readdirSync(GOLDEN_DIR)
  .filter((f) => f.endsWith(".json"))
  .sort()
  .map((f) => JSON.parse(fs.readFileSync(path.join(GOLDEN_DIR, f), "utf8")));

/**
 * TD-18 (fixed in M11.7): AiResultsConsumerJob used to "self-heal" needs_clarification into
 * an order whenever the comment had a buy verb and a code-like token, ignoring reason_codes.
 * In M11.3 the cases conditional / several-codes / several-colors / several-sizes were
 * it.fails (wrong order created), and quantity-zero / quantity-101 passed only by accident
 * (self-healed, then stopped later). Self-heal is now allowed only when reason_codes is
 * empty or only uncertain_intent / missing_action_keyword, so every no-order case must
 * also show that the self-heal path was NOT taken.
 */

const PRODUCT_CODE = "A12"; // the code every golden comment names
const pool = new pg.Pool({ connectionString: config.databaseUrl });
const noChat = {
  isConfigured: () => false,
  sendEvent: async () => true,
} as unknown as IIvsChatService;

/**
 * Variants the A12 product has for a case. A product with several sizes / colours is
 * exactly the D-14 situation (the customer names two of them); with only a default SKU
 * the consumer would stop at "invalid_variant" and hide TD-18.
 */
const VARIANTS: Record<string, string[]> = {
  "several-sizes": ["Size M", "Size XL"],
  "several-colors": ["Đỏ", "Đen"],
};
const DEFAULT_VARIANTS = ["mặc định"];

let product: { productId: string; liveId: string };

async function ensureProduct(): Promise<{ productId: string; liveId: string }> {
  // products.code is globally unique and AiResultsConsumerJob resolves by products.code,
  // so the product must carry the exact code from the golden files.
  const res = await pool.query<{ id: string; live_id: string }>(
    `INSERT INTO products (shop_id, code, name, status)
     VALUES (1, $1, 'Sản phẩm golden', 'active')
     ON CONFLICT (code) DO UPDATE SET status = 'active'
     RETURNING id, livestream_product_id::text AS live_id`,
    [PRODUCT_CODE]
  );
  return { productId: res.rows[0].id, liveId: res.rows[0].live_id };
}

/** Leave exactly these variants active on A12, each with plenty of stock. */
async function useVariants(names: string[]): Promise<void> {
  await pool.query("UPDATE product_skus SET status = 'archived' WHERE product_id = $1", [product.productId]);
  for (const name of names) {
    const slug = Buffer.from(name).toString("hex").slice(0, 16);
    const sku = await pool.query<{ id: string }>(
      `INSERT INTO product_skus (product_id, sku_code, variant_name, price, status)
       VALUES ($1, $2, $3, 199000, 'active')
       ON CONFLICT (sku_code) DO UPDATE SET status = 'active', variant_name = EXCLUDED.variant_name
       RETURNING id`,
      [product.productId, `SKU-GOLDEN-A12-${slug}`, name]
    );
    await pool.query(
      `INSERT INTO inventory (sku_id, on_hand_quantity, held_quantity) VALUES ($1, 1000, 0)
       ON CONFLICT (sku_id) DO UPDATE SET on_hand_quantity = 1000, held_quantity = 0`,
      [sku.rows[0].id]
    );
  }
}

beforeAll(async () => {
  product = await ensureProduct();
});
afterAll(async () => pool.end());

async function freshSession(): Promise<string> {
  const sessionId = await createLivestream(pool);
  await pool.query(
    `INSERT INTO livestream_products (livestream_id, product_id) VALUES ($1, $2)`,
    [sessionId, product.liveId]
  );
  return sessionId;
}

function withFreshIds(golden: Golden, sessionId: string) {
  return {
    ...golden.message,
    event_id: crypto.randomUUID(),
    comment_id: crypto.randomUUID(),
    session_id: sessionId,
    customer_id: crypto.randomUUID(),
  } as Record<string, unknown> & { customer_id: string; comment_id: string };
}

async function ordersFor(sessionId: string, customerId: string): Promise<number> {
  const res = await pool.query<{ n: string }>(
    `SELECT COUNT(*)::text AS n FROM orders WHERE livestream_id = $1 AND customer_id = $2`,
    [sessionId, customerId]
  );
  return Number(res.rows[0].n);
}

describe("golden files cover the agreed cases", () => {
  it("has exactly one valid purchase and the rest are clarifications or no-purchase", () => {
    expect(goldens.map((g) => g.case)).toEqual([
      "conditional", "no-purchase", "quantity-101", "quantity-zero",
      "several-codes", "several-colors", "several-sizes", "valid-order",
    ]);
    expect(goldens.filter((g) => g.message.intent.decision === "purchase_candidate").map((g) => g.case))
      .toEqual(["valid-order"]);
    expect(goldens.filter((g) => g.expected_commerce_outcome === "order").map((g) => g.case))
      .toEqual(["valid-order"]);
  });
});

describe("ConsumeAiResultsJob (AiResultProcessor.process) with real worker output", () => {
  const processor = new AiResultProcessor(pool, new PurchaseRequestService(pool, createDraftOrderService(pool)));

  for (const golden of goldens) {
    const expected = golden.expected_commerce_outcome === "order" ? 1 : 0;
    it(`${golden.case}: ${expected ? "creates one order" : "creates no order"}`, async () => {
      await useVariants(VARIANTS[golden.case] ?? DEFAULT_VARIANTS);
      const sessionId = await freshSession();
      const message = withFreshIds(golden, sessionId);
      await processor.process(JSON.stringify(message));
      expect(await ordersFor(sessionId, message.customer_id)).toBe(expected);
      const recorded = await pool.query<{ status: string }>(
        "SELECT status FROM purchase_requests WHERE comment_id = $1",
        [message.comment_id]
      );
      // Every AI result ends in exactly one purchase_requests row (order, queue or REJECTED).
      expect(recorded.rows).toHaveLength(1);
      if (!expected) expect(recorded.rows[0].status).toBe("REJECTED");
    });
  }
});

describe("TD-17: worker output broken in transit (schema-invalid variants of valid-order)", () => {
  // Not worker output (the worker never emits these): valid-order with one field broken,
  // as a buggy publisher or a manual SQS message would produce. Before M11.8 process()
  // threw, nothing was recorded and SQS redelivered the message until the DLQ.
  const processor = new AiResultProcessor(pool, new PurchaseRequestService(pool, createDraftOrderService(pool)));
  const valid = goldens.find((g) => g.case === "valid-order")!;
  const broken: Array<[string, (m: Record<string, unknown>) => Record<string, unknown>]> = [
    ["quantity 101", (m) => ({ ...m, intent: { ...(m.intent as object), quantity: 101 } })],
    ["unknown decision", (m) => ({ ...m, intent: { ...(m.intent as object), decision: "maybe" } })],
    ["missing intent", (m) => ({ ...m, intent: undefined })],
  ];

  for (const [label, breakIt] of broken) {
    it(`${label}: records REJECTED INVALID_AI_RESULT and creates no order`, async () => {
      await useVariants(DEFAULT_VARIANTS);
      const sessionId = await freshSession();
      const message = breakIt(withFreshIds(valid, sessionId)) as ReturnType<typeof withFreshIds>;
      await expect(processor.process(JSON.stringify(message))).resolves.toBeUndefined();
      expect(await ordersFor(sessionId, message.customer_id)).toBe(0);
      const recorded = await pool.query<{ status: string; reject_reason: string }>(
        "SELECT status, reject_reason FROM purchase_requests WHERE comment_id = $1",
        [message.comment_id]
      );
      expect(recorded.rows).toEqual([{ status: "REJECTED", reject_reason: "INVALID_AI_RESULT" }]);
      // Redelivery of the same broken message is a no-op (still exactly one row).
      await processor.process(JSON.stringify(message));
      const again = await pool.query("SELECT 1 FROM purchase_requests WHERE comment_id = $1", [message.comment_id]);
      expect(again.rows).toHaveLength(1);
    });
  }

  it("invalid JSON: nothing recorded, no throw (the job deletes the message)", async () => {
    await expect(processor.process("{ not json")).resolves.toBeUndefined();
  });
});

describe("AiResultsConsumerJob (processSingleMessage) with real worker output", () => {
  for (const golden of goldens) {
    const expected = golden.expected_commerce_outcome === "order" ? 1 : 0;
    const title = `${golden.case}: ${expected ? "creates one order" : "creates no order"}`;
    const body = async () => {
      const job = new AiResultsConsumerJob(pool, createDraftOrderService(pool), noChat);
      await useVariants(VARIANTS[golden.case] ?? DEFAULT_VARIANTS);
      const sessionId = await freshSession();
      const message = withFreshIds(golden, sessionId);
      const logSpy = vi.spyOn(console, "log");
      try {
        await job.processSingleMessage(message);
      } finally {
        logSpy.mockRestore();
      }
      expect(await ordersFor(sessionId, message.customer_id)).toBe(expected);
      const selfHealed = logSpy.mock.calls.some((c) => String(c[0]).includes("Self-healed"));
      expect(selfHealed).toBe(false);
    };
    it(title, body);
  }
});

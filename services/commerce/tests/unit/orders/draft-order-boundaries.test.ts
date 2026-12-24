/**
 * Giá trị biên của đơn nháp: số lượng mỗi dòng 1..100, số dòng 1..20.
 * Mỗi biên thử min-1, min, max và max+1.
 */

import { describe, expect, it } from "vitest";
import { CreateDraftOrderRequestSchema } from "../../../src/modules/order/schemas/order.schema.js";

function accepts(lines: { skuId: string; quantity: number }[]): boolean {
  return CreateDraftOrderRequestSchema.safeParse({
    customerId: "11111111-1111-4111-8111-111111111111",
    merchantId: "22222222-2222-4222-8222-222222222222",
    source: "BUTTON",
    lines,
  }).success;
}

describe("Đơn nháp: giá trị biên", () => {
  it.each([
    [0, false],
    [1, true],
    [100, true],
    [101, false],
  ])("số lượng %i -> nhận: %s", (quantity, expected) => {
    expect(accepts([{ skuId: "1", quantity }])).toBe(expected);
  });

  it.each([
    [0, false],
    [1, true],
    [20, true],
    [21, false],
  ])("%i dòng hàng -> nhận: %s", (lineCount, expected) => {
    const lines = Array.from({ length: lineCount }, (_, i) => ({
      skuId: String(i + 1),
      quantity: 1,
    }));
    expect(accepts(lines)).toBe(expected);
  });
});

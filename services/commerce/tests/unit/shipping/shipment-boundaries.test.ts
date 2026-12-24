/**
 * Giá trị biên của vận đơn: cân nặng 1..50.000 g, mỗi chiều 1..200 cm.
 * Mỗi biên thử min-1, min, max và max+1.
 */

import { describe, expect, it } from "vitest";
import { CreateShipmentSchema } from "../../../src/modules/shipping/schemas/shipment.schema.js";

function accepts(fields: { weightGram?: number; lengthCm?: number }): boolean {
  return CreateShipmentSchema.safeParse({
    orderId: "11111111-1111-4111-8111-111111111111",
    weightGram: 500,
    ...fields,
  }).success;
}

describe("Vận đơn: giá trị biên", () => {
  it.each([
    [0, false],
    [1, true],
    [50000, true],
    [50001, false],
  ])("cân nặng %i g -> nhận: %s", (weightGram, expected) => {
    expect(accepts({ weightGram })).toBe(expected);
  });

  it.each([
    [0, false],
    [1, true],
    [200, true],
    [201, false],
  ])("chiều dài %i cm -> nhận: %s", (lengthCm, expected) => {
    expect(accepts({ lengthCm })).toBe(expected);
  });
});

/**
 * Hàng đợi duyệt: thua cuộc đua và lỗi giữa giao dịch.
 *
 * Dựng cuộc đua bằng database thật thì phụ thuộc thời điểm. Ở đây cho
 * câu UPDATE trả về "không đổi dòng nào", đúng thứ mà bên thua thấy.
 */

import { describe, expect, it, vi } from "vitest";
import { PurchaseRequestService } from "../../../src/modules/order/services/purchase-request.service.js";
import { InvalidOrderStateError, OrderNotFoundError, SkuNotFoundError } from "../../../src/shared/errors/domain.errors.js";
import { fakePool } from "../../helpers/fake-pool.js";

vi.mock("../../../src/modules/order/services/draft-order.resolver.js", () => ({
  getOrCreateOpenDraft: vi.fn().mockResolvedValue({ orderId: "o-1", merged: false }),
}));
vi.mock("../../../src/modules/order/services/order-guards.js", () => ({
  evaluateGuards: vi.fn().mockResolvedValue({
    autoOrderAllowed: false, holdWhileReviewing: true, holdSeconds: 300, reasons: [],
  }),
}));

type Rules = NonNullable<Parameters<typeof fakePool>[0]>;
const REVIEW: Rules[number] = [/FROM purchase_requests\s+WHERE id = \$1\s+FOR UPDATE/, {
  rows: [{ id: "pr-1", status: "PENDING", customerId: "c", merchantId: "m", livestreamId: null }],
}];
const HOLDINGS: Rules[number] = [/FROM reservations\s+WHERE purchase_request_id/, {
  rows: [{ id: "r-1", skuId: "7", quantity: 1, requestedQuantity: 1 }],
}];
const SKU: Rules[number] = [/FROM product_skus WHERE id/, { rows: [{ id: "7", price: "1000" }] }];
const COMMENT = {
  customerId: "c", merchantId: "m", commentId: "cm-1", source: "COMMENT_AI" as const,
};

function setup(rules: Rules) {
  const db = fakePool(rules);
  return { db, service: new PurchaseRequestService(db.pool, {} as never) };
}

describe("duyệt đề nghị", () => {
  it.each<[string, Rules, unknown]>([
    ["không tồn tại", [], OrderNotFoundError],
    ["lượt giữ đã bị job quét trả hết", [REVIEW], InvalidOrderStateError],
    ["mã vừa ngừng bán", [REVIEW, HOLDINGS], SkuNotFoundError],
    ["nhân viên khác vừa duyệt trước", [REVIEW, HOLDINGS, SKU, [/INSERT INTO order_items/, { rows: [{ id: "i-1" }] }]], InvalidOrderStateError],
  ])("%s thì hoàn tác toàn bộ", async (_name, rules, errorType) => {
    const { db, service } = setup(rules);
    await expect(service.approve("pr-1")).rejects.toBeInstanceOf(errorType as never);
    expect(db.statements).toContain("ROLLBACK");
    expect(db.statements).not.toContain("COMMIT");
    expect(db.release).toHaveBeenCalledTimes(1);
  });
});

describe("từ chối và hết hạn", () => {
  it("nhân viên thua cuộc đua thì được báo lỗi, tồn không bị trả hai lần", async () => {
    const { db, service } = setup([REVIEW, HOLDINGS]);
    await expect(service.reject("pr-1")).rejects.toBeInstanceOf(InvalidOrderStateError);
    expect(db.statements.some((sql) => /FROM reservations/.test(sql))).toBe(false);
  });

  it("job quét thua cuộc đua là bình thường: trả null", async () => {
    expect(await setup([REVIEW]).service.expire("pr-1")).toBeNull();
  });

  it("nhưng lỗi khác thì phải ném ra", async () => {
    await expect(setup([]).service.expire("pr-1")).rejects.toBeInstanceOf(OrderNotFoundError);
  });
});

describe("đưa vào hàng đợi và quét", () => {
  it("mã không tồn tại thì hoàn tác, không để lại đề nghị mồ côi", async () => {
    const { db, service } = setup([[/INSERT INTO purchase_requests/, { rows: [{ id: "pr-1" }] }]]);
    await expect(
      service.submit({ customerId: "c", merchantId: "m", source: "COMMENT_AI", confidence: 0.6, lines: [{ skuId: "7", quantity: 1 }] })
    ).rejects.toBeInstanceOf(SkuNotFoundError);
    expect(db.statements).toContain("ROLLBACK");
  });

  it("câu quét quá hạn hỏng thì hoàn tác và trả kết nối", async () => {
    const { db, service } = setup([[/SKIP LOCKED/, new Error("db down")]]);
    await expect(service.findOverdue(10)).rejects.toThrow("db down");
    expect(db.statements).toContain("ROLLBACK");
    expect(db.release).toHaveBeenCalledTimes(1);
  });
});

describe("ghi lý do từ chối", () => {
  const seen: Rules[number] = [/WHERE comment_id = \$1/, { rows: [{ id: "pr-1" }] }];
  const load: Rules[number] = [/FROM purchase_requests pr/, { rows: [{ id: "pr-1", status: "REJECTED", orderId: null }] }];
  const duplicate = Object.assign(new Error("duplicate key"), { code: "23505" });

  it("bình luận gửi lại thì trả dòng cũ, không ghi thêm", async () => {
    const { db, service } = setup([seen, load]);
    expect((await service.recordRejected(COMMENT, "OUT_OF_STOCK")).id).toBe("pr-1");
    expect(db.statements.some((sql) => /INSERT INTO/.test(sql))).toBe(false);
  });

  it("hai bản giao song song: bên thua đọc lại dòng của bên thắng", async () => {
    let lookups = 0;
    const { service } = setup([
      // Lần đầu chưa có; lần hai, sau khi đụng khoá duy nhất, thì đã có.
      [/WHERE comment_id = \$1/, () => ({ rows: lookups++ === 0 ? [] : [{ id: "pr-1" }] })],
      [/INSERT INTO purchase_requests/, duplicate],
      load,
    ]);
    expect((await service.recordRejected(COMMENT, "OUT_OF_STOCK")).id).toBe("pr-1");
    expect(lookups).toBe(2);
  });

  it("lỗi không phải trùng khoá thì ném ra để message được giao lại", async () => {
    const { service } = setup([[/INSERT INTO purchase_requests/, new Error("db down")]]);
    await expect(service.recordRejected(COMMENT, "OUT_OF_STOCK")).rejects.toThrow("db down");
  });
});

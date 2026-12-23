/** Sổ địa chỉ và hồ sơ: đổi mặc định, lỗi hệ thống, tài khoản đã khoá. */

import express from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as repo from "../../../src/modules/address-book/repositories/address-book.repository.js";
import { createAddressBookRouter } from "../../../src/modules/address-book/routes/address-book.routes.js";
import { AddressBookService, AddressNotFoundError } from "../../../src/modules/address-book/services/address-book.service.js";
import { findProfile, updateProfile } from "../../../src/modules/profile/repositories/profile.repository.js";
import { listCurrentWards } from "../../../src/modules/shipping/address/current-wards.js";
import { activeUsers, bearer } from "../../helpers/access-token.js";
import { fakePool } from "../../helpers/fake-pool.js";

const PROVINCE = "TP. Hồ Chí Minh";
const INPUT = {
  recipientName: "Khách", recipientPhone: "0984122899", provinceName: PROVINCE,
  wardCode: listCurrentWards(PROVINCE)[0].code, streetLine: "1 Lê Duẩn",
};
const CLEAR_DEFAULT = /SET is_default = FALSE/;

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("cờ mặc định", () => {
  it.each([
    ["địa chỉ đầu tiên tự thành mặc định", "0", undefined, true, false],
    ["thêm địa chỉ mặc định mới thì bỏ cờ cũ trước", "2", true, true, true],
    ["thêm địa chỉ thường thì không đụng cờ cũ", "2", undefined, false, false],
  ])("%s", async (_name, count, isDefault, expectedDefault, clearsOld) => {
    const db = fakePool([[/count\(\*\)/, { rows: [{ n: count }] }], [/INSERT/, { rows: [{ id: "a" }] }]]);
    await new AddressBookService(db.pool).create(10, { ...INPUT, isDefault } as never);
    const insert = db.statements.findIndex((sql) => /INSERT/.test(sql));
    const clear = db.statements.findIndex((sql) => CLEAR_DEFAULT.test(sql));
    expect(db.query.mock.calls[insert][1]?.at(-1)).toBe(expectedDefault);
    expect(clear !== -1).toBe(clearsOld);
    if (clearsOld) expect(clear).toBeLessThan(insert);
  });

  it("sửa địa chỉ thường thành mặc định; đã mặc định rồi thì thôi", async () => {
    const update: [RegExp, { rows: unknown[] }] = [/SET recipient_name/, { rows: [{ id: "a", isDefault: false }] }];
    const db = fakePool([update]);
    expect((await new AddressBookService(db.pool).update(10, "a", { ...INPUT, isDefault: true } as never)).isDefault).toBe(true);
    expect(db.statements.some((sql) => CLEAR_DEFAULT.test(sql))).toBe(true);

    const already = fakePool([[/SET recipient_name/, { rows: [{ id: "a", isDefault: true }] }]]);
    await new AddressBookService(already.pool).update(10, "a", { ...INPUT, isDefault: true } as never);
    expect(already.statements.some((sql) => CLEAR_DEFAULT.test(sql))).toBe(false);
  });
});

describe("lỗi", () => {
  it.each([
    ["sửa", (s: AddressBookService) => s.update(10, "x", INPUT as never)],
    ["xoá", (s: AddressBookService) => s.remove(10, "x")],
    ["đặt mặc định", (s: AddressBookService) => s.setDefault(10, "x")],
  ])("%s địa chỉ không phải của mình → AddressNotFoundError, hoàn tác", async (_name, act) => {
    const db = fakePool();
    await expect(act(new AddressBookService(db.pool))).rejects.toBeInstanceOf(AddressNotFoundError);
    expect(db.statements.at(-1)).toBe("ROLLBACK");
    expect(db.release).toHaveBeenCalledTimes(1);
  });

  it("ROLLBACK cũng hỏng thì vẫn báo lỗi GỐC", async () => {
    const db = fakePool([[/count\(\*\)/, new Error("lỗi gốc")], [/ROLLBACK/, new Error("mất kết nối")]]);
    await expect(new AddressBookService(db.pool).create(10, INPUT as never)).rejects.toThrow("lỗi gốc");
    expect(db.release).toHaveBeenCalledTimes(1);
  });

  it("database hỏng: đọc danh sách trả 500, không lộ chi tiết", async () => {
    const app = express().use(createAddressBookRouter(activeUsers, fakePool([[/./, new Error("10.0.0.5")]]).pool));
    const res = await request(app).get("/").set("Authorization", bearer(10));
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain("10.0.0.5");
  });
});

describe("repository khi không có dòng nào", () => {
  it("sổ địa chỉ", async () => {
    const { client } = fakePool([[/./, { rows: [], rowCount: null }]]);
    expect(await repo.countAddresses(client, 10)).toBe(0);
    expect(await repo.setDefaultAddress(client, 10, "x")).toBe(false);
  });

  it("hồ sơ của tài khoản đã khoá là null", async () => {
    const { client } = fakePool();
    expect(await findProfile(client, 10)).toBeNull();
    expect(await updateProfile(client, 10, { fullName: "A", phone: null })).toBeNull();
  });
});

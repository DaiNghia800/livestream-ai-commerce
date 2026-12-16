/**
 * Sổ địa chỉ của tài khoản.
 *
 * Thứ được giữ chặt nhất ở đây là RANH GIỚI: địa chỉ của người này,
 * người kia có đoán đúng id cũng không xem, không sửa, không xoá
 * được — và câu trả lời phải giống hệt "không có", để không tiết lộ
 * id đó tồn tại.
 */

import crypto from "crypto";
import pg from "pg";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../../../src/app.js";
import { config } from "../../../src/config.js";

const pool = new pg.Pool({ connectionString: config.databaseUrl });
const app = createApp();

afterAll(async () => {
  await pool.end();
});

/** Đăng ký một tài khoản thật trên Postgres rồi lấy token. */
async function login(): Promise<string> {
  const email = `khach-${crypto.randomUUID()}@example.com`;
  const res = await request(app)
    .post("/api/auth/register")
    .send({ full_name: "Lê Trần Tiến", email, password: "mat-khau-123" });
  expect(res.status).toBe(201);
  return res.body.access_token as string;
}

const ADDRESS = {
  recipientName: "Lê Trần Tiến",
  recipientPhone: "0989541246",
  provinceName: "Khánh Hòa",
  // Sau 01/07/2025 các phường trung tâm Nha Trang gộp thành "Phường
  // Nha Trang" trong danh mục hai cấp chính thức — "Lộc Thọ" chỉ còn
  // trong danh mục ba cấp của hãng. Mã thật lấy qua API trong từng ca.
  wardCode: "22366",
  streetLine: "88 Trần Phú",
};

async function findWardCode(province: string, namePattern: RegExp): Promise<string> {
  const res = await request(app).get(
    `/api/shipments/wards-current?province=${encodeURIComponent(province)}`
  );
  const ward = (res.body.items as Array<{ code: string; name: string }>).find(
    (w) => namePattern.test(w.name)
  );
  expect(ward, `không thấy phường khớp ${namePattern}`).toBeDefined();
  return ward!.code;
}

describe("Sổ địa chỉ", () => {
  it("không đăng nhập thì 401, kể cả chỉ xem", async () => {
    expect((await request(app).get("/api/me/addresses")).status).toBe(401);
  });

  it("địa chỉ ĐẦU TIÊN tự thành mặc định", async () => {
    // Khách lưu một cái rồi vào màn xác nhận thấy ô trống là họ
    // tưởng chưa lưu.
    const token = await login();
    const wardCode = await findWardCode("Khánh Hòa", /^Phường Nha Trang$/);

    const res = await request(app)
      .post("/api/me/addresses")
      .set("Authorization", `Bearer ${token}`)
      .send({ ...ADDRESS, wardCode });

    expect(res.status).toBe(201);
    expect(res.body.isDefault).toBe(true);
    expect(res.body.wardName).toBe("Phường Nha Trang");
  });

  it("chỉ MỘT mặc định: đặt cái mới thì cái cũ mất cờ", async () => {
    const token = await login();
    const wardCode = await findWardCode("Khánh Hòa", /^Phường Nha Trang$/);
    const h = { Authorization: `Bearer ${token}` };

    const a = await request(app).post("/api/me/addresses").set(h).send({ ...ADDRESS, wardCode });
    const b = await request(app).post("/api/me/addresses").set(h)
      .send({ ...ADDRESS, wardCode, streetLine: "90 Trần Phú" });
    expect(b.body.isDefault).toBe(false);

    const place = await request(app).post(`/api/me/addresses/${b.body.id}/default`).set(h);
    expect(place.status).toBe(200);

    const list = place.body.items as Array<{ id: string; isDefault: boolean }>;
    expect(list.filter((x) => x.isDefault)).toHaveLength(1);
    expect(list.find((x) => x.id === b.body.id)?.isDefault).toBe(true);
    expect(list.find((x) => x.id === a.body.id)?.isDefault).toBe(false);
    // Mặc định luôn đứng đầu danh sách.
    expect(list[0].id).toBe(b.body.id);
  });

  it("xoá cái mặc định thì đôn cái mới nhất còn lại lên", async () => {
    const token = await login();
    const wardCode = await findWardCode("Khánh Hòa", /^Phường Nha Trang$/);
    const h = { Authorization: `Bearer ${token}` };

    const a = await request(app).post("/api/me/addresses").set(h).send({ ...ADDRESS, wardCode });
    const b = await request(app).post("/api/me/addresses").set(h)
      .send({ ...ADDRESS, wardCode, streetLine: "90 Trần Phú" });

    expect((await request(app).delete(`/api/me/addresses/${a.body.id}`).set(h)).status).toBe(204);

    const list = (await request(app).get("/api/me/addresses").set(h)).body.items;
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe(b.body.id);
    expect(list[0].isDefault).toBe(true);
  });

  it("phường không thuộc tỉnh đã chọn thì 400 ngay lúc lưu", async () => {
    // Lưu một địa chỉ hãng không tra ra thì đơn chỉ hỏng muộn hơn —
    // lúc shop bấm tạo vận đơn.
    const token = await login();
    const hanoiWard = await findWardCode("Hà Nội", /./);

    const res = await request(app)
      .post("/api/me/addresses")
      .set("Authorization", `Bearer ${token}`)
      .send({ ...ADDRESS, provinceName: "Khánh Hòa", wardCode: hanoiWard });

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/không thuộc tỉnh/);
  });

  it("tỉnh ngoài danh mục 34 đơn vị thì 400", async () => {
    const token = await login();
    const res = await request(app)
      .post("/api/me/addresses")
      .set("Authorization", `Bearer ${token}`)
      .send({ ...ADDRESS, provinceName: "Nha Trang" });
    expect(res.status).toBe(400);
  });

  it("KHÔNG xem, sửa, xoá được địa chỉ của người khác — và trả 404 như không có", async () => {
    const tokenA = await login();
    const tokenB = await login();
    const wardCode = await findWardCode("Khánh Hòa", /^Phường Nha Trang$/);

    const ownA = await request(app)
      .post("/api/me/addresses")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ ...ADDRESS, wardCode });
    const id = ownA.body.id as string;
    const hB = { Authorization: `Bearer ${tokenB}` };

    expect((await request(app).get("/api/me/addresses").set(hB)).body.items).toHaveLength(0);
    expect(
      (await request(app).patch(`/api/me/addresses/${id}`).set(hB).send({ ...ADDRESS, wardCode })).status
    ).toBe(404);
    expect((await request(app).delete(`/api/me/addresses/${id}`).set(hB)).status).toBe(404);
    expect((await request(app).post(`/api/me/addresses/${id}/default`).set(hB)).status).toBe(404);

    // Của A vẫn nguyên.
    const remainingA = (await request(app).get("/api/me/addresses").set({ Authorization: `Bearer ${tokenA}` })).body.items;
    expect(remainingA).toHaveLength(1);
  });

  it("quá trần 20 địa chỉ thì 409", async () => {
    const token = await login();
    const wardCode = await findWardCode("Khánh Hòa", /^Phường Nha Trang$/);
    const h = { Authorization: `Bearer ${token}` };

    for (let i = 0; i < 20; i += 1) {
      const r = await request(app).post("/api/me/addresses").set(h)
        .send({ ...ADDRESS, wardCode, streetLine: `${i + 1} Trần Phú` });
      expect(r.status).toBe(201);
    }
    const thu21 = await request(app).post("/api/me/addresses").set(h)
      .send({ ...ADDRESS, wardCode, streetLine: "21 Trần Phú" });
    expect(thu21.status).toBe(409);
  });

  it("nhãn Nhà riêng / Văn phòng lưu được và bỏ trống cũng được", async () => {
    const token = await login();
    const wardCode = await findWardCode("Khánh Hòa", /^Phường Nha Trang$/);
    const h = { Authorization: `Bearer ${token}` };

    const home = await request(app).post("/api/me/addresses").set(h)
      .send({ ...ADDRESS, wardCode, label: "HOME" });
    expect(home.status).toBe(201);
    expect(home.body.label).toBe("HOME");

    const blank = await request(app).post("/api/me/addresses").set(h)
      .send({ ...ADDRESS, wardCode, streetLine: "90 Trần Phú" });
    expect(blank.body.label).toBeNull();

    const edit = await request(app).patch(`/api/me/addresses/${blank.body.id}`).set(h)
      .send({ ...ADDRESS, wardCode, streetLine: "90 Trần Phú", label: "OFFICE" });
    expect(edit.body.label).toBe("OFFICE");

    const unknown = await request(app).post("/api/me/addresses").set(h)
      .send({ ...ADDRESS, wardCode, label: "SCHOOL" });
    expect(unknown.status).toBe(400);
  });

  it("trường lạ bị từ chối thay vì âm thầm bỏ qua", async () => {
    const token = await login();
    const wardCode = await findWardCode("Khánh Hòa", /^Phường Nha Trang$/);
    const res = await request(app)
      .post("/api/me/addresses")
      .set("Authorization", `Bearer ${token}`)
      .send({ ...ADDRESS, wardCode, userId: 1 });
    expect(res.status).toBe(400);
  });
});

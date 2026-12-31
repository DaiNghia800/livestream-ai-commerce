import { createHmac } from "node:crypto";
import { config } from "../../src/config.js";
import type { IAuthRepository } from "../../src/modules/login/repositories/auth.repository.js";

/** Header Authorization hợp lệ cho một tài khoản, ký như lúc đăng nhập thật. */
export function bearer(userId: number): string {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const unsigned = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({
    sub: String(userId), type: "access", exp: Math.floor(Date.now() / 1000) + 600,
  })}`;
  const signature = createHmac("sha256", config.secretKey).update(unsigned).digest("base64url");
  return `Bearer ${unsigned}.${signature}`;
}

/** Kho tài khoản giả: id nào cũng là một khách đang hoạt động. */
export const activeUsers = {
  findActiveUserById: async (id: number) => ({ id, role: "customer" }),
} as unknown as IAuthRepository;

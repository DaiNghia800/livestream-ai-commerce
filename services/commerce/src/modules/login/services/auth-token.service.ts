import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { config } from "../../../config.js";
import { User } from "../types/auth.types.js";

type TokenType = "access" | "refresh";

export interface RefreshTokenPayload {
  sub: string;
  role: string;
  type: "refresh";
  exp: number;
}

function createToken(user: User, type: TokenType, lifetimeSeconds: number): string {
  const now = Math.floor(Date.now() / 1000);
  const header = encodeBase64Url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = encodeBase64Url(
    JSON.stringify({
      sub: String(user.id),
      role: user.role,
      type,
      jti: randomUUID(),
      iat: now,
      exp: now + lifetimeSeconds,
    })
  );
  const unsignedToken = `${header}.${payload}`;
  const signature = createHmac("sha256", config.secretKey)
    .update(unsignedToken)
    .digest("base64url");

  return `${unsignedToken}.${signature}`;
}

function encodeBase64Url(value: string): string {
  return Buffer.from(value).toString("base64url");
}

export function createAccessToken(user: User): string {
  return createToken(user, "access", config.accessTokenMinutes * 60);
}

export function createRefreshToken(user: User): {
  token: string;
  expiresAt: Date;
} {
  const expiresAt = new Date(Date.now() + config.refreshTokenDays * 24 * 60 * 60 * 1000);
  return {
    token: createToken(user, "refresh", config.refreshTokenDays * 24 * 60 * 60),
    expiresAt,
  };
}

export function parseRefreshToken(token: string): RefreshTokenPayload | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;

  try {
    const header = JSON.parse(
      Buffer.from(parts[0], "base64url").toString("utf8")
    ) as { alg?: unknown; typ?: unknown };
    if (header.alg !== "HS256" || header.typ !== "JWT") return null;

    const expectedSignature = createHmac("sha256", config.secretKey)
      .update(`${parts[0]}.${parts[1]}`)
      .digest();
    const actualSignature = Buffer.from(parts[2], "base64url");
    if (
      actualSignature.length !== expectedSignature.length ||
      !timingSafeEqual(actualSignature, expectedSignature)
    ) {
      return null;
    }

    const payload = JSON.parse(
      Buffer.from(parts[1], "base64url").toString("utf8")
    ) as Partial<RefreshTokenPayload>;
    if (
      payload.type !== "refresh" ||
      typeof payload.sub !== "string" ||
      !/^[1-9]\d*$/.test(payload.sub) ||
      !Number.isSafeInteger(Number(payload.sub)) ||
      typeof payload.exp !== "number" ||
      !Number.isSafeInteger(payload.exp) ||
      payload.exp <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }

    return payload as RefreshTokenPayload;
  } catch {
    return null;
  }
}

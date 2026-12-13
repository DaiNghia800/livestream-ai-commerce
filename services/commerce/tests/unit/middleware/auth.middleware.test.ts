import { describe, expect, it, vi, beforeEach } from "vitest";
import { createHmac } from "node:crypto";
import { Request, Response, NextFunction } from "express";
import {
  authenticate,
  optionalAuthenticate,
  requireRole,
} from "../../../src/shared/auth/auth.middleware.js";
import { config } from "../../../src/config.js";
import type { IAuthRepository } from "../../../src/modules/login/repositories/auth.repository.js";

function makeToken(payloadObj: Record<string, unknown>, secret = config.secretKey): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString("base64url");
  const unsigned = `${header}.${payload}`;
  const sig = createHmac("sha256", secret).update(unsigned).digest("base64url");
  return `${unsigned}.${sig}`;
}

function makeValidAccessToken(sub = "15", exp = Math.floor(Date.now() / 1000) + 3600): string {
  return makeToken({
    sub,
    type: "access",
    exp,
  });
}

describe("auth.middleware - Unit Tests", () => {
  let mockRepo: { findActiveUserById: ReturnType<typeof vi.fn> };
  let req: Partial<Request>;
  let res: Partial<Response>;
  let next: NextFunction;

  beforeEach(() => {
    mockRepo = {
      findActiveUserById: vi.fn(),
    };

    req = {
      get: vi.fn(),
      header: vi.fn(),
    };

    res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    };

    next = vi.fn();
  });

  describe("authenticate", () => {
    it("returns 401 when Authorization header is missing", async () => {
      (req.get as any).mockReturnValue(undefined);

      const middleware = authenticate(mockRepo as unknown as IAuthRepository);
      await middleware(req as Request, res as Response, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ error: "Unauthorized" })
      );
      expect(next).not.toHaveBeenCalled();
    });

    it("returns 401 when Authorization header format is invalid", async () => {
      (req.get as any).mockReturnValue("Basic dXNlcjpwYXNz");

      const middleware = authenticate(mockRepo as unknown as IAuthRepository);
      await middleware(req as Request, res as Response, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(next).not.toHaveBeenCalled();
    });

    it("returns 401 when token is invalid or corrupted", async () => {
      (req.get as any).mockReturnValue("Bearer invalid.token.payload");

      const middleware = authenticate(mockRepo as unknown as IAuthRepository);
      await middleware(req as Request, res as Response, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(next).not.toHaveBeenCalled();
    });

    it("returns 401 when token payload structure is invalid or wrong type", async () => {
      const wrongTypeToken = makeToken({
        sub: "10",
        type: "refresh",
        exp: Math.floor(Date.now() / 1000) + 3600,
      });
      (req.get as any).mockReturnValue(`Bearer ${wrongTypeToken}`);

      const middleware = authenticate(mockRepo as unknown as IAuthRepository);
      await middleware(req as Request, res as Response, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(next).not.toHaveBeenCalled();
    });

    it("returns 401 when token is expired", async () => {
      const expiredToken = makeValidAccessToken("15", Math.floor(Date.now() / 1000) - 100);
      (req.get as any).mockReturnValue(`Bearer ${expiredToken}`);

      const middleware = authenticate(mockRepo as unknown as IAuthRepository);
      await middleware(req as Request, res as Response, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(next).not.toHaveBeenCalled();
    });

    it("returns 401 when token signature is forged", async () => {
      const forgedToken = makeToken({ sub: "15", type: "access", exp: Math.floor(Date.now() / 1000) + 3600 }, "wrong-secret-key");
      (req.get as any).mockReturnValue(`Bearer ${forgedToken}`);

      const middleware = authenticate(mockRepo as unknown as IAuthRepository);
      await middleware(req as Request, res as Response, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(next).not.toHaveBeenCalled();
    });

    it("returns 401 when token header algorithm is not HS256", async () => {
      const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
      const payload = Buffer.from(JSON.stringify({ sub: "15", type: "access", exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url");
      const badToken = `${header}.${payload}.invalidsig`;
      (req.get as any).mockReturnValue(`Bearer ${badToken}`);

      const middleware = authenticate(mockRepo as unknown as IAuthRepository);
      await middleware(req as Request, res as Response, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(next).not.toHaveBeenCalled();
    });

    it("returns 401 when token sub is not a valid numeric id", async () => {
      const badSubToken = makeToken({ sub: "not-a-number", type: "access", exp: Math.floor(Date.now() / 1000) + 3600 });
      (req.get as any).mockReturnValue(`Bearer ${badSubToken}`);

      const middleware = authenticate(mockRepo as unknown as IAuthRepository);
      await middleware(req as Request, res as Response, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(next).not.toHaveBeenCalled();
    });

    it("returns 401 when token is valid but user is not found or inactive", async () => {
      const validToken = makeValidAccessToken("99");
      (req.get as any).mockReturnValue(`Bearer ${validToken}`);
      mockRepo.findActiveUserById.mockResolvedValueOnce(null);

      const middleware = authenticate(mockRepo as unknown as IAuthRepository);
      await middleware(req as Request, res as Response, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ message: "Tài khoản không hoạt động hoặc không tồn tại" })
      );
      expect(next).not.toHaveBeenCalled();
    });

    it("attaches req.auth and calls next() on successful authentication", async () => {
      const validToken = makeValidAccessToken("15");
      (req.get as any).mockReturnValue(`Bearer ${validToken}`);
      mockRepo.findActiveUserById.mockResolvedValueOnce({
        id: 15,
        role: "shop_owner",
        merchantId: "merch-123",
        shopName: "Shop Thoi Trang",
      });

      const middleware = authenticate(mockRepo as unknown as IAuthRepository);
      await middleware(req as Request, res as Response, next);

      expect(req.auth).toEqual({
        userId: 15,
        role: "shop_owner",
        merchantId: "merch-123",
        shopName: "Shop Thoi Trang",
      });
      expect(next).toHaveBeenCalledOnce();
      expect(res.status).not.toHaveBeenCalled();
    });

    it("passes database error to next(error) when repository throws", async () => {
      const validToken = makeValidAccessToken("15");
      (req.get as any).mockReturnValue(`Bearer ${validToken}`);
      const dbErr = new Error("DB Connection Failed");
      mockRepo.findActiveUserById.mockRejectedValueOnce(dbErr);

      const middleware = authenticate(mockRepo as unknown as IAuthRepository);
      await middleware(req as Request, res as Response, next);

      expect(next).toHaveBeenCalledWith(dbErr);
    });
  });

  describe("optionalAuthenticate", () => {
    it("calls next() without error when Authorization header is absent", async () => {
      (req.get as any).mockReturnValue(undefined);

      const middleware = optionalAuthenticate(mockRepo as unknown as IAuthRepository);
      await middleware(req as Request, res as Response, next);

      expect(next).toHaveBeenCalledOnce();
      expect(req.auth).toBeUndefined();
    });

    it("calls next() and sets req.auth when valid token and active user found", async () => {
      const validToken = makeValidAccessToken("20");
      (req.get as any).mockReturnValue(`Bearer ${validToken}`);
      mockRepo.findActiveUserById.mockResolvedValueOnce({
        id: 20,
        role: "customer",
        merchantId: null,
        shopName: null,
      });

      const middleware = optionalAuthenticate(mockRepo as unknown as IAuthRepository);
      await middleware(req as Request, res as Response, next);

      expect(req.auth).toEqual({
        userId: 20,
        role: "customer",
        merchantId: null,
        shopName: null,
      });
      expect(next).toHaveBeenCalledOnce();
    });

    it("calls next() without setting req.auth when user is inactive or not found", async () => {
      const validToken = makeValidAccessToken("20");
      (req.get as any).mockReturnValue(`Bearer ${validToken}`);
      mockRepo.findActiveUserById.mockResolvedValueOnce(null);

      const middleware = optionalAuthenticate(mockRepo as unknown as IAuthRepository);
      await middleware(req as Request, res as Response, next);

      expect(req.auth).toBeUndefined();
      expect(next).toHaveBeenCalledOnce();
    });

    it("gracefully catches repository error and still calls next()", async () => {
      const validToken = makeValidAccessToken("20");
      (req.get as any).mockReturnValue(`Bearer ${validToken}`);
      mockRepo.findActiveUserById.mockRejectedValueOnce(new Error("Timeout"));

      const middleware = optionalAuthenticate(mockRepo as unknown as IAuthRepository);
      await middleware(req as Request, res as Response, next);

      expect(next).toHaveBeenCalledOnce();
      expect(req.auth).toBeUndefined();
    });
  });

  describe("requireRole", () => {
    it("returns 403 if req.auth is missing", () => {
      const middleware = requireRole("admin", "shop_owner");
      middleware(req as Request, res as Response, next);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(next).not.toHaveBeenCalled();
    });

    it("returns 403 if user role is not in allowedRoles", () => {
      req.auth = {
        userId: 1,
        role: "customer",
        merchantId: null,
        shopName: null,
      };

      const middleware = requireRole("admin", "shop_owner");
      middleware(req as Request, res as Response, next);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ error: "Forbidden" })
      );
      expect(next).not.toHaveBeenCalled();
    });

    it("calls next() when user role is allowed", () => {
      req.auth = {
        userId: 1,
        role: "shop_owner",
        merchantId: "merch-1",
        shopName: "Shop A",
      };

      const middleware = requireRole("admin", "shop_owner");
      middleware(req as Request, res as Response, next);

      expect(next).toHaveBeenCalledOnce();
      expect(res.status).not.toHaveBeenCalled();
    });
  });
});

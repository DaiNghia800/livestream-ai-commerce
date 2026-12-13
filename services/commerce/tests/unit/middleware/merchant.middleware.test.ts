import { describe, expect, it, vi } from "vitest";
import { Request, Response } from "express";
import { requireMerchantHeader } from "../../../src/shared/middleware/merchant.middleware.js";

describe("requireMerchantHeader middleware", () => {
  it("resolves merchantId from req.auth.merchantId when present and valid UUID", () => {
    const req = {
      header: vi.fn(),
      auth: {
        userId: 14,
        role: "shop_owner",
        merchantId: "602f2b35-dc09-466c-9658-b9ff858194bf",
      },
    } as unknown as Request;

    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    } as unknown as Response;

    const next = vi.fn();

    requireMerchantHeader(req, res, next);

    expect(req.merchantId).toBe("602f2b35-dc09-466c-9658-b9ff858194bf");
    expect(next).toHaveBeenCalledOnce();
    expect(res.status).not.toHaveBeenCalled();
  });

  it("falls back to X-Merchant-Id header when req.auth has no merchantId", () => {
    const req = {
      header: vi.fn().mockReturnValue("a0000000-0000-0000-0000-000000000001"),
      auth: undefined,
    } as unknown as Request;

    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    } as unknown as Response;

    const next = vi.fn();

    requireMerchantHeader(req, res, next);

    expect(req.merchantId).toBe("a0000000-0000-0000-0000-000000000001");
    expect(next).toHaveBeenCalledOnce();
    expect(res.status).not.toHaveBeenCalled();
  });

  it("rejects with 400 when neither auth nor header provides a valid merchantId", () => {
    const req = {
      header: vi.fn().mockReturnValue(undefined),
      auth: undefined,
    } as unknown as Request;

    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    } as unknown as Response;

    const next = vi.fn();

    requireMerchantHeader(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: "BadRequest",
      message: "X-Merchant-Id header is required",
    });
    expect(next).not.toHaveBeenCalled();
  });

  it("allows admin user to proceed without merchant header to view all shops", () => {
    const req = {
      header: vi.fn().mockReturnValue(undefined),
      auth: {
        userId: 1,
        role: "admin",
      },
    } as unknown as Request;

    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    } as unknown as Response;

    const next = vi.fn();

    requireMerchantHeader(req, res, next);

    expect(req.merchantId).toBeUndefined();
    expect(next).toHaveBeenCalledOnce();
    expect(res.status).not.toHaveBeenCalled();
  });

  it("allows admin user to proceed when header is 'ALL'", () => {
    const req = {
      header: vi.fn().mockReturnValue("ALL"),
      auth: {
        userId: 1,
        role: "admin",
      },
    } as unknown as Request;

    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    } as unknown as Response;

    const next = vi.fn();

    requireMerchantHeader(req, res, next);

    expect(req.merchantId).toBeUndefined();
    expect(next).toHaveBeenCalledOnce();
    expect(res.status).not.toHaveBeenCalled();
  });

  it("allows admin user to filter by a specific shop UUID", () => {
    const req = {
      header: vi.fn().mockReturnValue("602f2b35-dc09-466c-9658-b9ff858194bf"),
      auth: {
        userId: 1,
        role: "admin",
      },
    } as unknown as Request;

    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    } as unknown as Response;

    const next = vi.fn();

    requireMerchantHeader(req, res, next);

    expect(req.merchantId).toBe("602f2b35-dc09-466c-9658-b9ff858194bf");
    expect(next).toHaveBeenCalledOnce();
    expect(res.status).not.toHaveBeenCalled();
  });
});

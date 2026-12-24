/**
 * Bảng quyết định cho kết quả thanh toán VNPay.
 *
 * Chỉ luật R1 được ghi nhận tiền. R2 và R3 là hai luật bắt lỗi: nếu code
 * chỉ đọc một trong hai mã, hoặc viết nhầm `&&` thành `||`, thì ít nhất
 * một trong hai luật này đỏ.
 */

import crypto from "crypto";
import { describe, expect, it } from "vitest";
import { VnpayGateway } from "../../../src/modules/payment/gateways/index.js";

const HASH_SECRET = "khoa-gia-chi-dung-cho-test";

const gateway = new VnpayGateway({
  tmnCode: "TESTTMN1",
  hashSecret: HASH_SECRET,
  payUrl: "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html",
  returnUrl: "http://localhost:8000/api/payments/vnpay/return",
});

function signedCallback(responseCode: string, transactionStatus: string) {
  const params: Record<string, string> = {
    vnp_Amount: "10000000",
    vnp_ResponseCode: responseCode,
    vnp_TransactionNo: "14512345",
    vnp_TransactionStatus: transactionStatus,
    vnp_TxnRef: "T1",
  };
  const data = Object.keys(params)
    .sort()
    .map((key) => `${key}=${encodeURIComponent(params[key])}`)
    .join("&");
  const hash = crypto.createHmac("sha512", HASH_SECRET).update(data).digest("hex");
  return { ...params, vnp_SecureHash: hash };
}

describe("VNPay: bảng quyết định ResponseCode x TransactionStatus", () => {
  it.each([
    { rule: "R1", responseCode: "00", transactionStatus: "00", succeeded: true },
    { rule: "R2", responseCode: "00", transactionStatus: "02", succeeded: false },
    { rule: "R3", responseCode: "24", transactionStatus: "00", succeeded: false },
    { rule: "R4", responseCode: "24", transactionStatus: "02", succeeded: false },
  ])(
    "$rule: $responseCode / $transactionStatus -> succeeded = $succeeded",
    ({ responseCode, transactionStatus, succeeded }) => {
      const result = gateway.parseCallback(
        signedCallback(responseCode, transactionStatus),
        "IPN"
      );

      // Chữ ký phải đúng, để kết quả chỉ phụ thuộc vào hai mã.
      expect(result.signatureValid).toBe(true);
      expect(result.succeeded).toBe(succeeded);
    }
  );
});

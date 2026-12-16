"use client";

/**
 * Cổng thanh toán trực tuyến cho khách (theo mẫu 122d).
 *
 * Trước đây chọn "chuyển khoản / thẻ" ở bước xác nhận là đi vào ngõ
 * cụt: trang chỉ hiện khối chuyển khoản SePay, mà khối đó đòi năm
 * biến môi trường chưa ai điền, nên khách chỉ thấy một câu "shop
 * chưa cấu hình". Bốn cổng thật đã nằm sẵn trong mã nguồn — thiếu
 * đúng một lối để khách đi tới.
 *
 * ── BÀY CẢ CỔNG CHƯA KHAI KHOÁ ──
 *
 * Cổng thiếu khoá vẫn hiện, nhưng để mờ kèm đúng tên biến còn
 * thiếu. Ẩn đi thì shop không biết phải điền gì để bật, còn khách
 * không hiểu vì sao chỉ có một lựa chọn. Đây cũng là cách màn tạo
 * vận đơn đang làm với các hãng.
 */

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatMoney } from "@/lib/format";
import { paymentsApi } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import styles from "./customer-order-confirmation.module.css";

/**
 * Nhãn thương hiệu của cổng.
 *
 * Chữ đặt trên nền màu của hãng, KHÔNG phải tệp logo chính thức.
 * Muốn dùng logo thật thì phải tải tệp hãng phát hành về kho ảnh
 * của dự án và theo đúng quy định dùng nhãn hiệu của họ — vẽ lại
 * cho giống là chuyện khác hẳn.
 */
const BRANDS: Record<string, { text: string; className: string }> = {
  vnpay: { text: "VNPAY", className: "brandVnpay" },
  momo: { text: "MoMo", className: "brandMomo" },
  zalopay: { text: "ZaloPay", className: "brandZalopay" },
  mock: { text: "THỬ", className: "brandMock" },
};

export function CustomerOnlinePayment({
  token,
  amount,
}: {
  token: string;
  amount: string;
}) {
  const { data, loading, error } = useApi(
    () => paymentsApi.customerGateways(token),
    [token],
  );
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [payError, setPayError] = useState("");

  if (loading || error || !data) return null;

  const usable = data.filter((g) => g.ready);
  if (usable.length === 0 && data.length === 0) return null;

  const chosen = selected ?? usable[0]?.name ?? null;

  async function goToGateway() {
    if (!chosen || busy) return;
    setBusy(true);
    setPayError("");
    try {
      const { payUrl } = await paymentsApi.customerCheckout(token, chosen);
      // Rời khỏi trang: phiên thanh toán nằm ở phía cổng, không phải
      // ở đây. Dùng replace để nút Back không quay về một màn đã
      // mất ý nghĩa rồi bấm tạo thêm một phiên nữa.
      window.location.replace(payUrl);
    } catch (err) {
      setPayError(err instanceof Error ? err.message : "Không mở được cổng thanh toán.");
      setBusy(false);
    }
  }

  return (
    <Card>
      <h2>Thanh toán trực tuyến</h2>
      <p className="muted">
        Chọn cổng rồi bấm tiếp tục. Giao dịch diễn ra trên trang của cổng, hệ
        thống chỉ nhận kết quả báo về.
      </p>

      <div className={styles.gatewayBox}>
        <div className={styles.method}>
          {data.map((g) => {
            const brand = BRANDS[g.name];
            return (
              <label
                key={g.name}
                className={[
                  styles.paymentMethod,
                  chosen === g.name ? styles.paymentMethodActive : "",
                  g.ready ? "" : styles.paymentMethodOpen,
                ].filter(Boolean).join(" ")}
              >
                <input
                  type="radio"
                  name="payment-gateway"
                  value={g.name}
                  checked={chosen === g.name}
                  disabled={!g.ready}
                  onChange={() => setSelected(g.name)}
                />
                {brand && (
                  <span
                    className={`${styles.brand} ${styles[brand.className]}`}
                    aria-hidden="true"
                  >
                    {brand.text}
                  </span>
                )}
                <span>
                  <strong>{g.label}</strong>
                  {g.ready ? null : (
                    <span className="muted">
                      Shop chưa khai khoá. Thiếu: {g.missing.join(", ")}.
                    </span>
                  )}
                </span>
              </label>
            );
          })}
        </div>

        {payError && <div className="notice notice-danger" role="alert">{payError}</div>}

        {usable.length === 0 ? (
          <p className="muted">
            Chưa cổng nào được khai khoá. Hãy chọn thanh toán khi nhận hàng,
            hoặc liên hệ shop.
          </p>
        ) : (
          <Button onClick={goToGateway} disabled={busy || !chosen}>
            {busy ? "Đang mở cổng…" : `Tiếp tục thanh toán ${formatMoney(Number(amount))}`}
          </Button>
        )}
      </div>
    </Card>
  );
}

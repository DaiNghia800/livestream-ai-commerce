"use client";

/**
 * Hộp thoại đẩy đơn sang hãng vận chuyển.
 *
 * Hai điều cố ý KHÔNG làm ở đây:
 *
 *   1. Không hiện trước mã vận đơn hay mã vạch. Mã do hãng sinh, chỉ
 *      có SAU khi gọi API thành công — in trước rồi dán lên kiện là
 *      hãng không quét được.
 *   2. Không hiện tên bưu tá. Hãng chưa phân công ai ở thời điểm tạo
 *      đơn; sớm nhất là lúc kiện đang trên đường giao.
 *
 * Hãng chưa khai khoá thì để mờ kèm lý do, chứ không ẩn đi: shop cần
 * biết là có lựa chọn đó và thiếu gì để bật nó lên.
 */

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { shippingApi, type CarrierOption, type ShipmentDetail } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { useApi } from "@/lib/use-api";
import { carrierName } from "./labels";

/** Cân nặng mặc định khi shop chưa cân: 500 g là một kiện áo thường. */
const DEFAULT_WEIGHT = 500;

export function CreateShipmentDialog({
  orderId,
  orderCode,
  customerChoice = null,
  open,
  onClose,
  onCreated,
}: {
  orderId: string;
  orderCode: string;
  /** Dịch vụ khách đã chọn và trả phí lúc xác nhận; điền sẵn vào hộp thoại. */
  customerChoice?: { carrier: string; serviceCode: string | null; fee: string } | null;
  open: boolean;
  onClose: () => void;
  onCreated: (shipment: ShipmentDetail) => void;
}) {
  const { data: carriers } = useApi(() => shippingApi.carriers(), []);
  const hangs: CarrierOption[] = carriers ?? [];

  const [carrier, setCarrier] = useState(customerChoice?.carrier ?? "");
  const [weight, setWeight] = useState(String(DEFAULT_WEIGHT));
  const [length, setLength] = useState("");
  const [width, setWidth] = useState("");
  const [height, setHeight] = useState("");
  const [declaredValue, setDeclaredValue] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const weightNumber = Number(weight);
  const weightValid = Number.isInteger(weightNumber) && weightNumber > 0 && weightNumber <= 50000;
  const ghnTooHeavy = carrier === "ghn" && weightNumber >= 20000;
  const footer = !carrier || !weightValid || ghnTooHeavy || busy;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (footer) return;

    setBusy(true);
    setError("");
    try {
      const shipment = await shippingApi.create({
        orderId,
        carrier,
        // Giữ đúng dịch vụ khách đã trả tiền khi shop không đổi hãng.
        serviceCode: customerChoice && carrier === customerChoice.carrier ? customerChoice.serviceCode : undefined,
        weightGram: weightNumber,
        lengthCm: length ? Number(length) : null,
        widthCm: width ? Number(width) : null,
        heightCm: height ? Number(height) : null,
        insuranceValue: declaredValue || null,
        note: note.trim() || null,
      });
      onCreated(shipment);
      onClose();
    } catch (err) {
      // Nguyên văn lý do hãng từ chối. Đây là thứ shop mang đi hỏi
      // tổng đài, rút gọn lại là mất đúng phần cần.
      setError(err instanceof Error ? err.message : "Không tạo được vận đơn");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Tạo vận đơn cho ${orderCode}`}
      footer={
        <div className="dialog-footer">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Thoát
          </Button>
          <Button onClick={submit} disabled={footer}>
            {busy ? "Đang gửi hãng…" : "Tạo vận đơn"}
          </Button>
        </div>
      }
    >
      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor="ship-carrier">Đơn vị vận chuyển</label>
          <select
            id="ship-carrier"
            value={carrier}
            onChange={(e) => setCarrier(e.target.value)}
          >
            <option value="">— Chọn hãng —</option>
            {hangs.map((h) => (
              <option key={h.name} value={h.name} disabled={!h.ready}>
                {h.label}
                {h.ready ? "" : " (chưa khai khoá)"}
              </option>
            ))}
          </select>
          <p className="muted">
            Hãng để mờ là chưa điền khoá trong cấu hình. Chọn{" "}
            <strong>Shop tự giao</strong> nếu tự ship, trạng thái sẽ do shop bấm
            tay.
          </p>
          {customerChoice && (
            <p className={carrier === customerChoice.carrier ? "muted" : "field-error"}>
              Khách đã chọn <strong>{carrierName(customerChoice.carrier, customerChoice.serviceCode)}</strong> và
              trả phí {formatMoney(Number(customerChoice.fee))}.
              {carrier !== customerChoice.carrier && " Đổi hãng thì phần chênh phí là của shop."}
            </p>
          )}
        </div>

        <div className="field">
          <label htmlFor="ship-weight">Cân nặng (gram)</label>
          <input
            id="ship-weight"
            type="number"
            min={1}
            max={carrier === "ghn" ? 19999 : 50000}
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
          />
          {!weightValid && weight !== "" && (
            <span className="field-error">
              Cân nặng phải từ 1 đến 50.000 g. Nặng hơn thì phải tách kiện.
            </span>
          )}
          {weightValid && ghnTooHeavy && (
            <span className="field-error">
              GHN từ 20.000 g cần cân nặng và kích thước từng kiện. Ứng dụng
              chưa hỗ trợ nhập thông tin này; vui lòng chọn hãng khác. Không
              giảm cân nặng khai báo nếu kiện thực tế vẫn từ 20 kg.
            </span>
          )}
        </div>

        <div className="field">
          <label htmlFor="ship-l">Kích thước (cm) — không bắt buộc</label>
          <div style={{ display: "flex", gap: "var(--space-2)" }}>
            <input
              id="ship-l"
              type="number"
              min={1}
              max={200}
              placeholder="Dài"
              value={length}
              onChange={(e) => setLength(e.target.value)}
            />
            <input
              type="number"
              min={1}
              max={200}
              placeholder="Rộng"
              value={width}
              onChange={(e) => setWidth(e.target.value)}
              aria-label="Chiều rộng"
            />
            <input
              type="number"
              min={1}
              max={200}
              placeholder="Cao"
              value={height}
              onChange={(e) => setHeight(e.target.value)}
              aria-label="Chiều cao"
            />
          </div>
          <p className="muted">
            Bỏ trống thì hãng tính cước theo cân nặng. Hàng cồng kềnh mà không
            khai thì hãng cân lại ở kho và cước đội lên.
          </p>
        </div>

        <div className="field">
          <label htmlFor="ship-insurance">Khai giá hàng hoá (đồng)</label>
          <input
            id="ship-insurance"
            type="number"
            min={0}
            max={5000000}
            placeholder="0"
            value={declaredValue}
            onChange={(e) => setDeclaredValue(e.target.value)}
          />
          <p className="muted">
            Hãng bồi thường theo số này khi vỡ hoặc mất. Tối đa 5.000.000 đ.
          </p>
        </div>

        <div className="field">
          <label htmlFor="ship-note">Ghi chú cho bưu tá</label>
          <input
            id="ship-note"
            maxLength={500}
            placeholder="Giao giờ hành chính, gọi trước khi giao…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        {/* Nói trước để shop không đi tìm nút in ngay sau khi bấm tạo. */}
        <div className="notice notice-info">
          <p>
            Mã vận đơn do hãng cấp sau khi nhận đơn, nên phiếu gửi hàng chỉ in
            được ở màn chi tiết sau khi tạo xong.
          </p>
        </div>

        {error && <span className="field-error">{error}</span>}
      </form>
    </Dialog>
  );
}

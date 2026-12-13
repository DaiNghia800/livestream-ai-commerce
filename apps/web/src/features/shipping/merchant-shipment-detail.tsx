"use client";

/**
 * Chi tiết vận đơn.
 *
 * Hai thứ đáng giá nhất trên màn này:
 *
 *   - DÒNG THỜI GIAN. Khách gọi hỏi "hàng tới đâu rồi" thì đây là
 *     chỗ trả lời, nên mốc mới nhất phải nổi hẳn lên.
 *   - NHẬT KÝ SỰ KIỆN. Khi số liệu của ta và của hãng lệch nhau, đây
 *     là bằng chứng hãng đã báo gì và báo lúc nào.
 *
 * Mốc có mã lạ (hãng thêm trạng thái mới mà bảng tra của ta chưa có)
 * vẫn hiện ra kèm cảnh báo. Giấu đi thì không ai biết mà bổ sung.
 */

import { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Boxes,
  Check,
  FlaskConical,
  Package,
  Plus,
  RefreshCw,
  Link2,
  Truck,
  Wallet,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  ErrorState,
  LoadingState,
} from "@/components/feedback/states";
import { formatDateTime, formatMoney } from "@/lib/format";
import { shippingApi, type ShipmentStatus } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import {
  FORWARD_LEGS,
  currentLeg,
  CANCELLABLE,
  OFF_ROUTE,
  MANUAL_CHECKPOINTS,
  shipmentStatuses,
  carrierName,
} from "./labels";
import styles from "./shipment-detail.module.css";

export function MerchantShipmentDetail({ shipmentId }: { shipmentId: string }) {
  const { data, loading, error, reload } = useApi(
    () => shippingApi.detail(shipmentId),
    [shipmentId],
  );
  const [running, setRunning] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);

  if (loading) return <LoadingState />;
  if (error || !data) {
    return (
      <div className={styles.page}>
        <ErrorState action={<Button onClick={reload}>Thử lại</Button>} />
      </div>
    );
  }

  const shipment = data;
  const cancelled = CANCELLABLE.includes(shipment.status);
  const selfDelivery = shipment.carrier === "self";
  const clickableCheckpoints = shipment.status === "CREATED"
    ? MANUAL_CHECKPOINTS.filter((m) => m === "PICKED_UP")
    : shipment.status === "PICKED_UP" || shipment.status === "OUT_FOR_DELIVERY"
      ? MANUAL_CHECKPOINTS.filter((m) => m === "OUT_FOR_DELIVERY" || m === "DELIVERED" || m === "FAILED" || m === "RETURNED")
      : shipment.status === "FAILED"
        ? MANUAL_CHECKPOINTS.filter((m) => m === "OUT_FOR_DELIVERY" || m === "RETURNED")
        : [];
  const label = shipmentStatuses[shipment.status] ?? {
    label: shipment.status,
    tone: "neutral" as const,
  };

  async function runTask(task: () => Promise<unknown>) {
    setRunning(true);
    setActionError(null);
    try {
      await task();
      reload();
    } catch (err) {
      // Giữ NGUYÊN VĂN lý do hãng trả về: đó là thứ shop cần để gọi
      // điện hỏi họ, dịch lại hay rút gọn là mất thông tin.
      setActionError(err instanceof Error ? err.message : "Thao tác thất bại");
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className={styles.page}>
      <Link className={styles.back} href="/admin/shipping">
        <ArrowLeft size={16} /> Danh sách vận đơn
      </Link>

      <header className={styles.head}>
        <div>
          <div className={styles.titleRow}>
            <h1 className={styles.code}>{shipment.trackingCode ?? "Chưa có mã"}</h1>
            <Badge tone={label.tone}>{label.label}</Badge>
          </div>
          <p className={styles.sub}>
            Đơn{" "}
            <Link href={`/admin/orders/${shipment.orderCode}`}>{shipment.orderCode}</Link> ·{" "}
            {carrierName(shipment.carrier, shipment.serviceCode)} · tạo lúc{" "}
            {formatDateTime(shipment.createdAt)}
          </p>
        </div>

        <div className={styles.actions}>
          {shipment.trackingToken && (
            <Button
              variant="secondary"
              onClick={() => {
                const link = `${window.location.origin}/tracking/${shipment.trackingToken}`;
                void navigator.clipboard?.writeText(link);
                setLinkCopied(true);
              }}
            >
              <Link2 size={16} />{" "}
              {linkCopied ? "Đã chép link" : "Link cho khách"}
            </Button>
          )}
          <Button variant="secondary" onClick={reload} disabled={running}>
            <RefreshCw size={16} /> Làm mới
          </Button>
          {cancelled && (
            <Button
              variant="danger"
              disabled={running}
              onClick={() => runTask(() => shippingApi.cancel(shipment.id))}
            >
              <Ban size={16} /> Huỷ vận đơn
            </Button>
          )}
        </div>
      </header>

      {actionError && (
        <div className={`${styles.notice} ${styles.noticeBad}`}>
          <AlertTriangle size={16} />
          <span>{actionError}</span>
        </div>
      )}

      {shipment.failureReason && (
        <div className={`${styles.notice} ${styles.noticeBad}`}>
          <AlertTriangle size={16} />
          <span>
            <strong>{shipment.status === "REQUESTED" ? "Chờ xác minh:" : "Hãng báo:"}</strong> {shipment.failureReason}
          </span>
        </div>
      )}

      {!cancelled && shipment.status !== "DELIVERED" && shipment.status !== "RETURNED" && shipment.status !== "REQUESTED" && (
        <div className={`${styles.notice} ${styles.noticeInfo}`}>
          <Package size={16} />
          <span>
            Hàng đã bàn giao cho hãng nên không huỷ được nữa. Muốn dừng giao
            thì liên hệ thẳng tổng đài của hãng.
          </span>
        </div>
      )}

      <div className={styles.cards}>
        <div className={styles.card}>
          <span className={styles.cardLabel}>
            <Truck size={14} /> Đơn vị vận chuyển
          </span>
          <span className={styles.cardValue}>
            {carrierName(shipment.carrier, shipment.serviceCode)}
          </span>
          <span className={styles.cardNote}>
            mã gửi hãng: {shipment.clientOrderCode}
          </span>
        </div>

        <div className={styles.card}>
          <span className={styles.cardLabel}>
            <Wallet size={14} /> Tiền thu hộ
          </span>
          <span className={styles.cardValue}>
            {Number(shipment.codAmount) > 0
              ? formatMoney(Number(shipment.codAmount))
              : "0 đ"}
          </span>
          <span className={styles.cardNote}>
            {Number(shipment.codAmount) > 0
              ? "bưu tá thu khi giao"
              : "khách đã thanh toán trước"}
          </span>
        </div>

        <div className={styles.card}>
          <span className={styles.cardLabel}>Cước vận chuyển</span>
          <span className={styles.cardValue}>
            {formatMoney(Number(shipment.feeActual ?? shipment.feeQuoted ?? 0))}
          </span>
          {/* Hãng cân lại ở kho rồi chốt cước. Phần chênh shop chịu,
              nên nói rõ chứ không im lặng đổi số. */}
          <span className={styles.cardNote}>
            {shipment.feeActual && shipment.feeQuoted && shipment.feeActual !== shipment.feeQuoted
              ? `báo giá ${formatMoney(Number(shipment.feeQuoted))}, hãng chốt lại sau khi cân`
              : "theo báo giá lúc tạo"}
          </span>
        </div>

        <div className={styles.card}>
          <span className={styles.cardLabel}>Đồng bộ gần nhất</span>
          <span className={styles.cardValue}>
            {shipment.lastSyncedAt ? formatDateTime(shipment.lastSyncedAt) : "chưa có"}
          </span>
          <span className={styles.cardNote}>
            {shipment.deliveryAttempt > 0
              ? `đã giao hụt ${shipment.deliveryAttempt} lần`
              : `cân nặng ${shipment.weightGram} g`}
          </span>
        </div>
      </div>

      <ProgressBar status={shipment.status} />

      <section className={styles.panel}>
        <div className={styles.panelHead}>
          <Package size={16} /> Thông tin bưu kiện
        </div>
        <div className={styles.panelBody}>
          <div className={styles.partyPair}>
            <ShipmentPartyBox label="Nơi gửi" parties={shipment.sender} isSender />
            <ShipmentPartyBox label="Nơi nhận" parties={shipment.recipient} />
          </div>

          <dl className={styles.specs}>
            <Specs label="Hàng hoá">
              {shipment.items.length === 0
                ? "—"
                : shipment.items
                    .map((i) => `${i.skuCode} × ${i.quantity}`)
                    .join(", ")}
            </Specs>
            <Specs label="Kích thước đóng gói">
              {shipment.lengthCm && shipment.widthCm && shipment.heightCm
                ? `${shipment.lengthCm}×${shipment.widthCm}×${shipment.heightCm} cm`
                : "chưa khai"}
            </Specs>
            <Specs label="Khối lượng">{shipment.weightGram} g</Specs>
            <Specs label="Giá trị khai giá">
              {Number(shipment.insuranceValue ?? 0) > 0
                ? formatMoney(Number(shipment.insuranceValue))
                : "không khai"}
            </Specs>
            <Specs label="Bên trả cước">
              {/* Hệ thống luôn gửi "người gửi trả" cho hãng. Hiện ra
                  để shop không phải mở portal hãng mới biết. */}
              Shop trả
            </Specs>
            <Specs label="Dự kiến giao">
              {shipment.expectedDeliveryText ?? "hãng chưa tính"}
            </Specs>
            {shipment.pickedUpAt && (
              <Specs label="Hãng lấy hàng lúc">
                {formatDateTime(shipment.pickedUpAt)}
              </Specs>
            )}
            {shipment.deliveredAt && (
              <Specs label="Giao xong lúc">
                {formatDateTime(shipment.deliveredAt)}
              </Specs>
            )}
          </dl>

          {shipment.note && (
            <p className={styles.note}>
              <strong>Dặn bưu tá:</strong> {shipment.note}
            </p>
          )}
        </div>
      </section>

      <div className={styles.grid}>
        <section className={styles.panel}>
          <div className={styles.panelHead}>
            <Truck size={16} /> Hành trình bưu kiện
          </div>
          <div className={styles.panelBody}>
            {shipment.events.length === 0 ? (
              <p className={styles.checkpointDescription}>Chưa có mốc nào.</p>
            ) : (
              <ol className={styles.timeline}>
                {shipment.events.map((e, i) => (
                  <li
                    key={`${e.eventCode}-${e.occurredAt}`}
                    className={`${styles.checkpoint} ${i === 0 ? styles.checkpointLatest : ""}`}
                  >
                    <span className={styles.dot} />
                    <div className={styles.checkpointBody}>
                      <div className={styles.checkpointHead}>
                        <span className={styles.checkpointName}>
                          {e.mappedStatus
                            ? (shipmentStatuses[e.mappedStatus]?.label ??
                              e.mappedStatus)
                            : e.eventCode}
                        </span>
                        <span className={styles.checkpointTime}>
                          {formatDateTime(e.occurredAt)}
                        </span>
                        {i === 0 && <Badge tone="neutral">mới nhất</Badge>}
                      </div>
                      {e.description && (
                        <p className={styles.checkpointDescription}>{e.description}</p>
                      )}
                      {!e.mappedStatus && (
                        <span className={styles.checkpointUnmapped}>
                          mã hãng chưa có trong bảng tra: {e.eventCode}
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}

            {selfDelivery && clickableCheckpoints.length > 0 && (
              <>
                <p className={styles.checkpointDescription} style={{ marginTop: 16 }}>
                  Đơn tự giao không có hãng nào báo về, trạng thái do shop bấm.
                </p>
                <div className={styles.manual}>
                  {clickableCheckpoints.map((m) => (
                    <Button
                      key={m}
                      variant="secondary"
                      disabled={running}
                      onClick={() =>
                        runTask(() =>
                          shippingApi.pushStatus(shipment.id, m as ShipmentStatus),
                        )
                      }
                    >
                      {shipmentStatuses[m]?.label ?? m}
                    </Button>
                  ))}
                </div>
              </>
            )}
          </div>
        </section>

        {shipment.simulated.length > 0 && (
          <section className={styles.panel}>
            <div className={styles.panelHead}>
              <FlaskConical size={16} /> Giả lập hãng (môi trường thử)
            </div>
            <div className={styles.panelBody}>
              <p className={styles.checkpointDescription}>
                Sandbox của hãng không có bưu tá nên vận đơn nằm mãi ở
                &ldquo;chờ lấy hàng&rdquo;. Các nút dưới đây bắn gói tin
                đúng như hãng gửi, đi qua đủ lớp xác thực và chống trùng —
                bấm hai lần cùng một mốc sẽ bị chặn, đúng như thật.
              </p>
              <div className={styles.manual}>
                {shipment.simulated.map((m) => (
                  <Button
                    key={m.code}
                    variant="secondary"
                    disabled={running}
                    onClick={() =>
                      runTask(() => shippingApi.simulate(shipment.id, m.code))
                    }
                  >
                    {m.label}
                    <span className={styles.carrierCode}>{m.code}</span>
                  </Button>
                ))}
              </div>
            </div>
          </section>
        )}

        <section className={styles.panel}>
          <div className={styles.panelHead}>Nhật ký sự kiện từ hãng</div>
          <div className={styles.panelBody}>
            {shipment.events.length === 0 ? (
              <p className={styles.checkpointDescription}>Chưa nhận được gói tin nào.</p>
            ) : (
              <table className={styles.log}>
                <thead>
                  <tr>
                    <th>Thời gian</th>
                    <th>Mã sự kiện</th>
                    <th>Ánh xạ</th>
                  </tr>
                </thead>
                <tbody>
                  {shipment.events.map((e) => (
                    <tr key={`log-${e.eventCode}-${e.occurredAt}`}>
                      <td>{formatDateTime(e.occurredAt)}</td>
                      <td>{e.eventCode}</td>
                      <td>{e.mappedStatus ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

/** Một đầu của hành trình. Thiếu dữ liệu thì nói thẳng là thiếu. */
function ShipmentPartyBox({
  label,
  parties,
  isSender = false,
}: {
  label: string;
  parties: { name: string | null; phone: string | null; streetLine: string | null;
         wardName: string | null; districtName: string | null;
         provinceName: string | null } | null;
  isSender?: boolean;
}) {
  const close = parties
    ? [parties.streetLine, parties.wardName, parties.districtName, parties.provinceName]
        .filter(Boolean)
        .join(", ")
    : "";

  return (
    <div className={styles.party}>
      <span className={styles.partyLabel}>
        {isSender ? <Package size={13} /> : <Truck size={13} />} {label}
      </span>
      {parties?.name ? (
        <>
          <span className={styles.partyName}>
            {parties.name}
            {parties.phone && <span className={styles.partyPhone}>{parties.phone}</span>}
          </span>
          <span className={styles.partyAddress}>{close || "chưa có địa chỉ"}</span>
        </>
      ) : (
        <span className={styles.partyAddress}>chưa có</span>
      )}
    </div>
  );
}

function Specs({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className={styles.specsRow}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/**
 * Thanh tiến trình ngang.
 *
 * Dòng thời gian bên dưới kể đủ mọi chuyện nhưng phải đọc mới hiểu.
 * Thanh này trả lời trong một cái liếc: hàng đang ở đoạn nào.
 *
 * Vận đơn đi lệch đường thuận (giao hỏng, hoàn về, bị huỷ) thì KHÔNG
 * vẽ thanh. Ép một đơn đã hoàn về vào thanh "đang giao → giao xong"
 * là nói dối ngay chỗ dễ nhìn nhất.
 */
function ProgressBar({ status }: { status: string }) {
  if (OFF_ROUTE.has(status)) return null;

  const current = currentLeg(status);
  if (current < 0) return null;

  const icons = {
    CREATED: Plus,
    PICKED_UP: Package,
    IN_TRANSIT: Boxes,
    OUT_FOR_DELIVERY: Truck,
    DELIVERED: Check,
  };
  const delivered = status === "DELIVERED";

  return (
    <ol className={styles.progress} aria-label="Tiến trình giao hàng">
      {FORWARD_LEGS.map((c, i) => {
        const done = delivered || i < current;
        const currentLeg = !delivered && i === current;
        const Icon = icons[c.status];
        return (
          <li
            key={c.status}
            className={[
              styles.leg,
              done ? styles.legDone : "",
              currentLeg ? styles.legCurrent : "",
            ]
              .filter(Boolean)
              .join(" ")}
            aria-current={currentLeg ? "step" : undefined}
            aria-label={`${c.label}: ${done ? "hoàn tất" : currentLeg ? "đang thực hiện" : "chưa tới"}`}
          >
            <span className={styles.legDot}><Icon size={22} aria-hidden="true" /></span>
            <span className={styles.legName}>{c.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

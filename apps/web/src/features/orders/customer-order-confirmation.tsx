"use client";

/**
 * Trang khách xác nhận đơn chốt trong phiên live.
 *
 * Dựng theo mẫu 120d. Ba thứ mẫu đòi mà hệ thống CHƯA có dữ liệu —
 * giá gốc gạch ngang, quà tặng kèm, voucher freeship — được bỏ hẳn
 * chứ không vẽ số giả: đây là màn khách thật đọc trước khi trả tiền.
 *
 * ── VÌ SAO BỐ CỤC NÀY ──
 *
 * Cột trái kể "bạn đã mua gì", cột phải hỏi "bạn trả thế nào". Khung
 * "giữ chỗ" nằm trên cùng cột phải, ngay cạnh nút xác nhận: nó nói rõ
 * hàng chỉ được trừ kho lúc bấm xác nhận — bấm sớm vẫn có lợi, nhưng
 * không ai bị đồng hồ dí. Đơn nháp không giữ tồn và không hết hạn.
 */

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState } from "@/components/feedback/states";
import {
  addressBookApi,
  layTokenKhach,
  ordersApi,
  paymentsApi,
  shippingApi,
  type UserAddress,
} from "@/lib/api";
import { carrierName } from "@/features/shipping/labels";
import { formatMoney } from "@/lib/format";
import { useApi } from "@/lib/use-api";
import styles from "./customer-order-confirmation.module.css";
import { AddressFormDialog, AddressPickerDialog } from "./address-book-dialog";
import { AddressPicker } from "./address-picker";
import { PaymentMethodPicker, DeliveryAddress, isPriceChangedError, confirmErrorMessage, type PaymentMethod } from "./checkout-parts";
import { ShippingPickerBlock, shippingFeeText, useShippingPicker } from "./shipping-picker";
import { CustomerBankTransfer } from "./customer-bank-transfer";
import { CustomerOnlinePayment } from "./customer-online-payment";

export function CustomerOrderConfirmation({ token }: { token: string }) {
  const { data, error, loading, reload } = useApi(
    () => ordersApi.confirmPreview(token),
    [token],
  );
  const [recipientName, setRecipientName] = useState("");
  const [recipientPhone, setRecipientPhone] = useState("");
  const [provinceName, setProvinceName] = useState("");
  const [wardCode, setWardCode] = useState("");
  const [streetLine, setStreetLine] = useState("");
  const [picker, setPicker] = useState<"province" | "ward" | null>(null);
  const [note, setNote] = useState("");
  const [payment, setPayment] = useState<PaymentMethod>("COD");
  // Sổ địa chỉ CHỈ khi đã đăng nhập. Khách live không bắt buộc có tài
  // khoản — thiết kế token của trang này dựa trên điều đó — nên không
  // đăng nhập thì form tay vẫn nguyên như cũ, không chặn ai.
  const loggedIn = Boolean(layTokenKhach());
  const addressBook = useApi(
    () => (loggedIn ? addressBookApi.list() : Promise.resolve([] as UserAddress[])),
    [loggedIn],
  );
  // Địa chỉ khách chọn trong sổ; null = lấy mặc định (hay cái đầu tiên).
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [addressDialog, setAddressDialog] = useState<"pick" | "add" | null>(null);
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState("");
  // Tiền về qua webhook của cổng, KHÔNG qua trình duyệt khách. Không
  // hỏi lại thì màn hình đứng ở "chờ thanh toán" dù đã thu xong, và
  // khách rất dễ trả thêm lần nữa.
  const { paid, method } = usePaymentDone(token, data?.status);
  // Cổng thanh toán đưa trình duyệt về đây kèm ?payment=ok|error. Chỉ là
  // lời cổng nói với trình duyệt; trạng thái thật vẫn lấy từ server ở trên.
  const gatewayResult = useSearchParams().get("payment");
  // Tiền về thì đơn đổi trạng thái phía server (giữ hàng → CONFIRMED, hay
  // hết hàng → CANCELLED): đọc lại để màn hình nói đúng chuyện đã xảy ra.
  useEffect(() => {
    if (paid) reload();
  }, [paid, reload]);
  // Chọn COD là xong việc tại đây: không có cổng nào để đi tiếp, và
  // không được lẫn với khối chuyển khoản.
  const isCod = method === "COD";
  const provinces = useApi(() => shippingApi.provinces(), []);
  const wards = useApi(
    () => provinceName ? shippingApi.currentWards(provinceName) : Promise.resolve([]),
    [provinceName],
  );

  // Dùng sổ khi đã đăng nhập và sổ đọc được. Token hết hạn (401) thì
  // lùi về form tay — không chặn khách chỉ vì phiên đăng nhập cũ.
  const useAddressBook = loggedIn && !addressBook.error;
  const addresses = useAddressBook ? addressBook.data ?? null : null;
  const selectedAddress = addresses
    ? addresses.find((d) => d.id === selectedAddressId) ??
      addresses.find((d) => d.isDefault) ??
      addresses[0] ??
      null
    : null;
  const selectedWard = wards.refreshing ? undefined : wards.data?.find((ward) => ward.code === wardCode);
  const addressReady = useAddressBook
    ? Boolean(selectedAddress)
    : Boolean(provinceName && selectedWard && streetLine.trim().length >= 3);
  const confirmable = data?.status === "DRAFT" || data?.status === "PENDING_CONFIRMATION";

  // Số nhà gõ tay thì chờ khách ngừng gõ nửa giây rồi mới hỏi giá, khỏi
  // bắn một request mỗi phím. Set state trong callback của timer, không
  // phải đồng bộ trong effect.
  const [deferredStreetLine, setDeferredStreetLine] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDeferredStreetLine(streetLine.trim()), 500);
    return () => clearTimeout(t);
  }, [streetLine]);

  // Địa chỉ để xin bảng giá: chỉ khi đơn còn xác nhận được và địa chỉ đã đủ.
  const quoteAddress = confirmable && addressReady
    ? useAddressBook && selectedAddress
      ? { provinceName: selectedAddress.provinceName, wardCode: selectedAddress.wardCode, streetLine: selectedAddress.streetLine }
      : deferredStreetLine.length >= 3
        ? { provinceName, wardCode, streetLine: deferredStreetLine }
        : null
    : null;
  const ship = useShippingPicker(
    quoteAddress
      ? () => ordersApi.shippingOptions(token, { ...quoteAddress, paymentMethod: payment })
      : null,
    [token, quoteAddress?.provinceName, quoteAddress?.wardCode, quoteAddress?.streetLine, payment],
  );
  const { selectedOption, loadingFee } = ship;

  if (loading) return <LoadingState />;
  if (error) {
    if (error.status === 404) {
      return (
        <EmptyState
          title="Không tìm thấy liên kết xác nhận"
          description="Liên kết có thể đã sai. Hãy nhờ shop gửi lại đúng liên kết của đơn."
        />
      );
    }
    // Đơn đã nối với một tài khoản: chỉ chủ đơn mới mở được.
    if (error.status === 401 || error.status === 403) {
      return (
        <div className="state" role="alert">
          <h2>{error.status === 401 ? "Đăng nhập để xem đơn này" : "Đơn này thuộc tài khoản khác"}</h2>
          <p>
            {error.status === 401
              ? "Đơn được đặt bằng một tài khoản. Hãy đăng nhập đúng tài khoản đó rồi mở lại liên kết."
              : "Bạn đang đăng nhập bằng tài khoản không phải người đặt đơn. Đăng xuất rồi đăng nhập đúng tài khoản để tiếp tục."}
          </p>
          {error.status === 401 && <Link className="button button-primary" href="/login">Đăng nhập</Link>}
        </div>
      );
    }
    return <ErrorState action={<Button onClick={reload}>Thử lại</Button>} />;
  }
  if (!data) return null;

  const canConfirm = confirmable;
  const itemCount = data.items.reduce((sum, item) => sum + item.quantity, 0);
  // Tiền hàng tách khỏi phí ship: trước khi xác nhận, phí lấy từ dòng
  // khách đang chọn; sau đó lấy đúng con số server đã ghi vào đơn.
  const recordedFee = Number(data.shippingFee ?? 0);
  const goodsAmount = Number(data.totalAmount) - recordedFee;
  const shippingFee = canConfirm ? Number(selectedOption?.fee ?? 0) : recordedFee;
  const grandTotal = goodsAmount + shippingFee;
  // Bình luận gốc của dòng đầu tiên là đủ: khách nhận ra đơn của mình
  // ngay khi thấy chính câu họ đã gõ.
  const syntax = data.items.find((item) => item.sourceComment)?.sourceComment;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canConfirm || busy || !addressReady) return;
    setBusy(true);
    setSubmitError("");
    try {
      // Đã đăng nhập thì gửi đúng địa chỉ đã chọn trong sổ; khách vãng
      // lai thì gửi những gì họ gõ.
      const address = useAddressBook && selectedAddress
        ? {
            recipientName: selectedAddress.recipientName,
            recipientPhone: selectedAddress.recipientPhone,
            provinceName: selectedAddress.provinceName,
            wardCode: selectedAddress.wardCode,
            streetLine: selectedAddress.streetLine,
          }
        : {
            recipientName: recipientName.trim(),
            recipientPhone: recipientPhone.trim(),
            provinceName,
            wardCode,
            streetLine: streetLine.trim(),
          };
      await ordersApi.confirm(token, {
        ...address,
        note: note.trim(),
        paymentMethod: payment,
        // Gửi đúng giá khách đang thấy; server báo giá lại và từ chối nếu lệch.
        shippingOption: ship.choice,
      });
      reload();
    } catch (cause) {
      setSubmitError(confirmErrorMessage(cause, data?.items ?? []));
      // Phí đổi giữa chừng: lấy bảng giá mới để khách chọn lại.
      if (isPriceChangedError(cause)) ship.reload();
      // Tải lại để trang phản ánh đúng trạng thái thật — form giữ
      // nguyên những gì khách đã gõ.
      reload();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.page}>
      <ThreeSteps current={canConfirm ? 1 : 2} />

      <div className={styles.heading}>
        <p className="eyebrow">ĐƠN HÀNG CỦA BẠN</p>
        <h1>Xác nhận đơn {data.orderCode}</h1>
        <p className="muted">Kiểm tra sản phẩm và địa chỉ trước khi chốt đơn.</p>
      </div>

      {data.status === "CANCELLED" && data.cancelReason === "OUT_OF_STOCK_AT_PAYMENT" ? (
        <div className="notice notice-danger" role="alert">
          <strong>Rất tiếc, hết hàng đúng lúc tiền về.</strong> Đơn đã bị huỷ
          và shop sẽ hoàn lại số tiền bạn đã chuyển.
        </div>
      ) : paid && data.status !== "AWAITING_PAYMENT" ? (
        <div className="notice notice-info" role="status">
          <strong>Đã nhận được thanh toán, hàng đã được giữ cho bạn.</strong> Shop
          sẽ đóng gói và bàn giao cho đơn vị vận chuyển.
        </div>
      ) : null}
      {data.status === "AWAITING_PAYMENT" && !isCod && !paid && gatewayResult === "ok" && (
        <div className="notice notice-info" role="status">
          <strong>Cổng báo thanh toán thành công.</strong> Đang chờ hệ thống
          ghi nhận tiền về; trang sẽ tự cập nhật, bạn không cần trả lại.
        </div>
      )}
      {data.status === "AWAITING_PAYMENT" && !isCod && !paid && gatewayResult === "error" && (
        <div className="notice notice-danger" role="alert">
          <strong>Thanh toán không thành công hoặc đã bị huỷ ở cổng.</strong> Hàng
          chưa được giữ. Bạn có thể chọn cổng và thanh toán lại bên dưới.
        </div>
      )}
      {data.status === "AWAITING_PAYMENT" && !isCod && gatewayResult !== "ok" && (
        <div className="notice notice-warning" role="status">
          <strong>Đơn đang chờ thanh toán.</strong> Hàng chưa được giữ; ngay
          khi tiền về, hệ thống giữ hàng và chuyển đơn sang đã xác nhận.
          Chọn cổng thanh toán bên dưới.
        </div>
      )}
      {isCod && !paid && (
        <div className="notice notice-info" role="status">
          <strong>Đã chốt đơn.</strong> Bạn thanh toán bằng tiền mặt khi
          nhận hàng. Shop sẽ đóng gói và bàn giao cho đơn vị vận chuyển.
        </div>
      )}
      {!canConfirm && !paid && !isCod && data.status !== "AWAITING_PAYMENT" && !(data.status === "CANCELLED" && data.cancelReason === "OUT_OF_STOCK_AT_PAYMENT") && (
        <div className={data.status === "CONFIRMED" || data.status === "PROCESSING" || data.status === "SHIPPING" || data.status === "COMPLETED" ? "notice notice-info" : "notice notice-warning"} role="status">
          {data.status === "EXPIRED" || data.status === "CANCELLED" || data.status === "RETURNED"
            ? "Đơn này đã đóng. Hãy liên hệ shop nếu bạn vẫn muốn mua."
            : "Đơn đã được xác nhận. Xem thông tin thanh toán bên dưới."}
        </div>
      )}
      {data.status === "CONFIRMED" && !data.addressNormalized && (
        <div className="notice notice-warning" role="status">
          Địa chỉ cần shop kiểm tra thêm trước khi gửi hàng. Vui lòng liên hệ shop để xác nhận phường/xã và tỉnh/thành phố.
        </div>
      )}

      <div className={styles.columns}>
        <div className={styles.column}>
          {(data.livestreamTitle || syntax) && (
            <Card>
              <div className={styles.aiHead}>
                <span className={styles.aiLabel}>AI chốt đơn tự động</span>
                {data.livestreamTitle && (
                  <span className={styles.aiSession}>
                    Phiên “{data.livestreamTitle}”
                  </span>
                )}
              </div>
              {syntax && (
                <p className={styles.aiSyntax}>
                  <span>Bình luận của bạn:</span>
                  <code>{syntax}</code>
                </p>
              )}
            </Card>
          )}

          <Card>
            <h2>Sản phẩm đã chốt</h2>
            <ul className={styles.items}>
              {data.items.map((item) => (
                <li key={item.id}>
                  {item.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      className={styles.image}
                      src={item.imageUrl}
                      alt=""
                      loading="lazy"
                    />
                  ) : (
                    <span className={styles.imagePlaceholder} aria-hidden="true" />
                  )}
                  <div>
                    <strong>{item.productName || item.skuCode || `Mã ${item.skuId}`}</strong>
                    <span className="muted">
                      {item.variantName ? `${item.variantName} · ` : ""}
                      {item.skuCode}
                    </span>
                    <span className="muted">
                      {item.quantity} × {formatMoney(Number(item.unitPrice))}
                    </span>
                    {item.isPartial && <span className={styles.partial}>Bạn chọn {item.requestedQty}, lúc chốt shop chỉ còn {item.quantity}.</span>}
                  </div>
                  <strong>{formatMoney(item.quantity * Number(item.unitPrice))}</strong>
                </li>
              ))}
            </ul>
          </Card>

          <Card>
            <h2>Thông tin nhận hàng</h2>
            {canConfirm ? (
              <form id="confirm-form" className={styles.form} onSubmit={submit}>
                {useAddressBook ? (
                  // Đã đăng nhập: một dòng địa chỉ như các sàn, "Thay đổi"
                  // mở popup chọn trong sổ. Không có ô nào để gõ lại.
                  <DeliveryAddress
                    loading={!addresses}
                    address={selectedAddress}
                    onChange={() => setAddressDialog("pick")}
                    onAdd={() => setAddressDialog("add")}
                  />
                ) : (
                  <>
                    <Input label="Họ và tên người nhận" value={recipientName} onChange={(e) => setRecipientName(e.target.value)} maxLength={150} required autoComplete="name" />
                    <Input label="Số điện thoại" value={recipientPhone} onChange={(e) => setRecipientPhone(e.target.value)} maxLength={20} minLength={9} required autoComplete="tel" inputMode="tel" />
                    <div className="field">
                      <label htmlFor="customer-province">Tỉnh / Thành phố</label>
                      <button id="customer-province" className={styles.addressChoice} type="button" onClick={() => setPicker("province")} aria-label="Chọn tỉnh/thành">
                        {provinceName || "Chọn tỉnh/thành"}
                      </button>
                    </div>
                    <div className="field">
                      <label htmlFor="customer-ward">Phường / Xã / Đặc khu</label>
                      <button id="customer-ward" className={styles.addressChoice} type="button" onClick={() => setPicker("ward")} disabled={!provinceName} aria-label="Chọn phường/xã">
                        {selectedWard?.name ?? (provinceName ? "Chọn phường/xã" : "Chọn tỉnh/thành trước")}
                      </button>
                    </div>
                    <Input label="Số nhà, tên đường" value={streetLine} onChange={(e) => setStreetLine(e.target.value)} minLength={3} maxLength={200} required autoComplete="off" placeholder="12 Nguyễn Huệ" />
                  </>
                )}
                <div className="field">
                  <label htmlFor="customer-note">Ghi chú giao hàng cho shipper (không bắt buộc)</label>
                  <textarea id="customer-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Giao giờ hành chính, gọi trước khi giao." />
                </div>
              </form>
            ) : data.recipientName ? (
              <dl className="kv">
                <div><dt>Người nhận</dt><dd>{data.recipientName}</dd></div>
                <div><dt>Số điện thoại</dt><dd>{data.recipientPhone}</dd></div>
                <div><dt>Địa chỉ</dt><dd>{data.shippingAddress}</dd></div>
                {data.shippingCarrier && (
                  <div>
                    <dt>Vận chuyển</dt>
                    <dd>
                      {carrierName(data.shippingCarrier, data.shippingServiceCode)}
                      {recordedFee > 0 ? ` · ${formatMoney(recordedFee)}` : " · miễn phí"}
                    </dd>
                  </div>
                )}
              </dl>
            ) : <p className="muted">Chưa có thông tin nhận hàng.</p>}
          </Card>

          {/* Khối QR nằm ở cột trái cho cân: cột phải sau khi xác
              nhận đã dài gấp đôi, còn bên này trống một mảng lớn. */}
          {!isCod && ["AWAITING_PAYMENT", "CONFIRMED", "PROCESSING", "SHIPPING", "COMPLETED"].includes(data.status) && (
            <CustomerBankTransfer token={token} />
          )}
        </div>

        <div className={styles.column}>
          {canConfirm && (
            <Card>
              <HoldNotice itemCount={itemCount} />
            </Card>
          )}

          {canConfirm && (
            <Card>
              <h2>Phương thức vận chuyển</h2>
              <ShippingPickerBlock ship={ship} />
            </Card>
          )}

          {canConfirm && (
            <Card>
              <h2>Phương thức thanh toán</h2>
              <div className={styles.method}>
                <PaymentMethodPicker
                  value="COD"
                  selected={payment}
                  onSelect={setPayment}
                  name="COD – Thanh toán khi nhận hàng"
                  open="Được kiểm tra hàng trước khi thanh toán bằng tiền mặt."
                />
                <PaymentMethodPicker
                  value="ONLINE"
                  selected={payment}
                  onSelect={setPayment}
                  name="Chuyển khoản / ví điện tử"
                  open="Quét mã QR ngân hàng ngay sau khi xác nhận đơn."
                />
              </div>
            </Card>
          )}

          <Card>
            <h2>Chi tiết thanh toán</h2>
            <div className={styles.summary}>
              <div>
                <span>Tạm tính ({itemCount} sản phẩm)</span>
                <span>{formatMoney(goodsAmount)}</span>
              </div>
              <div className={selectedOption || !canConfirm ? undefined : "muted"} data-testid="shipping-fee">
                <span>Phí vận chuyển</span>
                <span>
                  {canConfirm
                    ? shippingFeeText(ship, formatMoney)
                    : data.shippingCarrier
                      ? recordedFee > 0 ? formatMoney(recordedFee) : "Miễn phí"
                      : "shop báo sau khi chốt địa chỉ"}
                </span>
              </div>
            </div>
            <div className={styles.total}>
              <span>Tổng thanh toán</span>
              <strong data-testid="grand-total">{formatMoney(grandTotal)}</strong>
            </div>

            {submitError && <div className="notice notice-danger" role="alert">{submitError}</div>}

            {canConfirm && (
              <>
                <Button type="submit" form="confirm-form" disabled={busy || !addressReady || loadingFee}>
                  {busy ? "Đang xác nhận…" : loadingFee ? "Đang lấy phí vận chuyển…" : "Xác nhận đơn hàng"}
                </Button>
                <p className={styles.commitment}>
                  Bằng việc xác nhận, bạn đồng ý với điều khoản mua hàng
                  livestream của shop.
                </p>
              </>
            )}
          </Card>

          {/* Đặt TRONG cột phải, không thả rơi xuống đáy trang: cột
              phải là nơi trả lời "bạn trả thế nào", và sau khi xác
              nhận thì nó trống hẳn nếu hai thẻ này nằm chỗ khác. */}
          {/* Thu xong thì GIẤU hẳn. Để nguyên là mời khách trả lần
              hai cho một đơn đã thanh toán — lỗi tiền bạc, không
              phải lỗi hiển thị. */}
          {!paid && !isCod && ["AWAITING_PAYMENT", "CONFIRMED", "PROCESSING"].includes(data.status) && (
            <CustomerOnlinePayment token={token} amount={data.totalAmount} />
          )}
        </div>
      </div>

      {addressDialog === "pick" && addresses && (
        <AddressPickerDialog
          items={addresses}
          selectedId={selectedAddress?.id ?? null}
          onSelect={setSelectedAddressId}
          onClose={() => setAddressDialog(null)}
          onChange={() => addressBook.reload()}
        />
      )}
      {addressDialog === "add" && (
        <AddressFormDialog
          initial={null}
          isFirst={(addresses?.length ?? 0) === 0}
          onClose={() => setAddressDialog(null)}
          onSaved={(d) => {
            setSelectedAddressId(d.id);
            setAddressDialog(null);
            addressBook.reload();
          }}
        />
      )}
      {picker === "province" && (
        <AddressPicker
          title="Chọn tỉnh/thành"
          items={(provinces.data ?? []).map((name) => ({ code: name, name }))}
          loading={provinces.loading || provinces.refreshing}
          error={Boolean(provinces.error)}
          onClose={() => setPicker(null)}
          onSelect={(code) => {
            if (code !== provinceName) {
              setProvinceName(code);
              setWardCode("");
            }
            setPicker(null);
          }}
        />
      )}
      {picker === "ward" && (
        <AddressPicker
          title={`Chọn phường/xã · ${provinceName}`}
          items={wards.refreshing ? [] : wards.data ?? []}
          loading={wards.loading || wards.refreshing}
          error={Boolean(wards.error)}
          onClose={() => setPicker(null)}
          onSelect={(code) => { setWardCode(code); setPicker(null); }}
        />
      )}
    </div>
  );
}

/**
 * Ba bước của một đơn chốt live.
 *
 * Không phải trang trí: khách tới đây từ một bình luận, chưa chắc
 * hiểu mình đang ở đâu trong quy trình và còn phải làm gì nữa.
 */
function ThreeSteps({ current }: { current: number }) {
  const step = ["Bình luận chốt", "Xác nhận đơn", "Shop giao hàng"];
  return (
    <ol className={styles.threeSteps} aria-label="Các bước đặt hàng">
      {step.map((name, i) => (
        <li
          key={name}
          className={[
            styles.step,
            i < current ? styles.stepDone : "",
            i === current ? styles.stepCurrent : "",
          ].filter(Boolean).join(" ")}
          aria-current={i === current ? "step" : undefined}
        >
          <span className={styles.stepNumber}>{i < current ? "✓" : i + 1}</span>
          <span>{name}</span>
        </li>
      ))}
    </ol>
  );
}

/**
 * Khung "giữ chỗ" thay cho đồng hồ đếm ngược.
 *
 * Đơn nháp không giữ tồn và không có hạn: hàng chỉ được trừ kho đúng
 * lúc bấm xác nhận, ai bấm trước được trước. Nói thẳng điều đó — kể
 * cả vế "có thể hết" — hơn là một đồng hồ dí khách, hoặc một lời hứa
 * giữ hàng mà hệ thống không giữ.
 */
function HoldNotice({ itemCount }: { itemCount: number }) {
  return (
    <div className={styles.holdNotice}>
      <span className={styles.holdNoticeLabel}>Đơn của bạn đang chờ xác nhận</span>
      <p className={styles.holdNoticeError}>
        Link này không hết hạn. <strong>{itemCount}</strong> sản phẩm chỉ được trừ
        kho khi bạn bấm xác nhận — mã nào hết trước lúc đó, bạn sẽ được báo
        ngay tại đây.
      </p>
    </div>
  );
}

/**
 * Hỏi lại tình trạng thu tiền cho tới khi xong.
 *
 * Dừng hẳn khi đã thu đủ — để nguyên vòng lặp thì một tab bỏ quên
 * sẽ gọi máy chủ mãi mãi. Cũng không chạy khi đơn chưa xác nhận:
 * lúc đó chưa có khoản thu nào để mà hỏi.
 */
function usePaymentDone(
  token: string,
  status?: string
): { paid: boolean; method: "COD" | "ONLINE" | null } {
  const [done, setDone] = useState(false);
  const [method, setMethod] = useState<"COD" | "ONLINE" | null>(null);

  // COD không bao giờ "PAID" qua cổng — tiền về sau khi giao. Biết là
  // COD rồi thì thôi hỏi, để một tab bỏ quên không gọi máy chủ mãi.
  const waiting =
    !done &&
    method !== "COD" &&
    (status === "AWAITING_PAYMENT" || status === "CONFIRMED" || status === "PROCESSING");

  useEffect(() => {
    if (!waiting) return;
    let cancelled = false;

    const ask = async () => {
      try {
        const result = await paymentsApi.customerPaymentStatus(token);
        if (cancelled) return;
        if (result.method === "COD" || result.method === "ONLINE") {
          setMethod(result.method);
        }
        if (result.status === "PAID") setDone(true);
      } catch {
        // Mạng chập một nhịp không phải lý do để bỏ cuộc; lần hỏi
        // sau vẫn chạy.
      }
    };

    // Hỏi NGAY một lần: khách vừa chốt COD mà phải chờ 5 giây mới
    // thấy "đã chốt" là 5 giây tưởng trang treo.
    void ask();
    const id = setInterval(ask, 5000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [token, waiting]);

  return { paid: done, method };
}

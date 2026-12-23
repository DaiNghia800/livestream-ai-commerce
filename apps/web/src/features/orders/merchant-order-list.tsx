"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  Eye,
  FileText,
  Package,
  PackageCheck,
  Printer,
  ArrowUpDown,
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Filter,
  RefreshCw,
  Search,
  Wallet,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingState } from "@/components/feedback/states";
import { formatCountdown, formatDateTime, formatMoney } from "@/lib/format";
import { ordersApi, type OrderDetail, type OrderListItem } from "@/lib/api";
import { getLivestreamDetail } from "@/features/livestream/api/get-livestreams";
import { useApi } from "@/lib/use-api";
import { useNow } from "@/lib/use-now";
import { orderSources, orderStatuses } from "./labels";
import {
  applyFilters,
  countConditions,
  newRow,
  useCloseOnOutsideClick,
  OrderFilterBuilder,
  defaultRows,
  type FilterRow,
  type MatchMode,
} from "./order-filter-builder";
import styles from "./merchant-order-list.module.css";
import zebra from "@/styles/zebra-table.module.css";
import { downloadXlsx } from "@/lib/export-xlsx";
import {
  PRINT_LIMIT,
  moHopThoaiIn,
  PrintableOrders,
  loadDetails,
} from "./print-orders";

/**
 * Dãy số trang để hiển thị, rút gọn bằng dấu ba chấm.
 *
 * Một phiên live vài trăm đơn chia 20 dòng là hơn chục trang — bày
 * hết ra thì thanh phân trang dài hơn cả bảng.
 */
function pageList(
  current: number,
  sum: number,
): Array<number | "gap"> {
  if (sum <= 7) {
    return Array.from({ length: sum }, (_, i) => i + 1);
  }

  const list = new Set<number>([1, sum, current]);
  // Kèm một trang hai bên trang đang đứng để bấm qua lại cho nhanh.
  if (current - 1 > 1) list.add(current - 1);
  if (current + 1 < sum) list.add(current + 1);

  const sorted = [...list].sort((a, b) => a - b);
  const result: Array<number | "gap"> = [];
  let before = 0;
  for (const t of sorted) {
    if (before && t - before > 1) result.push("gap");
    result.push(t);
    before = t;
  }
  return result;
}

/**
 * Những trạng thái không huỷ được nữa.
 *
 * Khai chung với trang chi tiết để hai nơi không lệch nhau — danh
 * sách cho bấm mà chi tiết lại chặn thì người dùng bấm vào ngõ cụt.
 */
export const NOT_CANCELLABLE = ["SHIPPING", "COMPLETED", "RETURNED", "CANCELLED", "EXPIRED"];

/** Giây còn lại của lượt giữ hàng, tính từ mốc backend trả về. */
function secondsLeft(heldUntil: string | null, now: number): number | null {
  if (!heldUntil) return null;
  return Math.max(0, Math.round((new Date(heldUntil).getTime() - now) / 1000));
}

/** Các kiểu sắp xếp bảng. */
const SORT_OPTIONS = [
  { key: "newest", label: "Mới nhất trước" },
  { key: "oldest", label: "Cũ nhất trước" },
  { key: "expiring", label: "Sắp hết hạn giữ" },
  { key: "amountDesc", label: "Tiền cao → thấp" },
  { key: "amountAsc", label: "Tiền thấp → cao" },
] as const;

type SortKey = (typeof SORT_OPTIONS)[number]["key"];

/** Số đơn tối đa một lần tải (trần của API). */
const LOAD_LIMIT = 200;

export function MerchantOrderList({
  livestreamId,
}: {
  /** Có thì chỉ hiện đơn của phiên live này (mở từ trang chi tiết phiên). */
  livestreamId?: string;
} = {}) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("newest");
  // Mở sẵn bốn điều kiện hay dùng; chưa chọn giá trị nên chưa lọc gì.
  const [rows, setRows] = useState<FilterRow[]>(defaultRows);
  const [mode, setMode] = useState<MatchMode>("ALL");
  const [page, setPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(20);
  const [filterOpen, setFilterOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [printSlips, setPrintSlips] = useState<OrderDetail[]>([]);
  const [printing, setPrinting] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Tải MỘT lô rồi lọc tại chỗ. Bộ dựng điều kiện vượt xa những gì API
  // lọc được (chỉ trạng thái và nguồn), mà đẩy từng tổ hợp xuống server
  // thì mỗi lần sửa một điều kiện lại phải chờ mạng.
  //
  // Lọc theo phiên thì đẩy xuống server: tải 200 đơn mới nhất của cả
  // shop rồi lọc tại chỗ sẽ sót đơn của phiên cũ.
  const { data, loading, error, refreshing, reload } = useApi(
    () => ordersApi.list({ limit: LOAD_LIMIT, livestreamId }),
    [livestreamId],
  );
  // Tên phiên chỉ để hiển thị: lỗi thì vẫn hiện danh sách, chỉ thiếu tên.
  const { data: sessionTitle, loading: sessionLoading } = useApi(
    () =>
      livestreamId
        ? getLivestreamDetail(livestreamId).then((s) => s.title)
        : Promise.resolve(null),
    [livestreamId],
  );
  const orders = useMemo(() => data ?? [], [data]);
  const now = useNow(orders.length > 0);

  // `now` bằng 0 ở lần render đầu (xem useNow). Truyền thẳng chứ không
  // lùi về Date.now(): gọi hàm không thuần khiết trong thân render thì
  // mỗi lần render ra một kết quả khác.
  const filtered = useMemo(() => {
    const key = query.toLocaleLowerCase("vi").trim();

    const list = orders.filter((o) => {
      if (key) {
        const text = `${o.orderCode} ${o.recipientName ?? ""} ${o.recipientPhone ?? ""}`;
        if (!text.toLocaleLowerCase("vi").includes(key)) return false;
      }
      return applyFilters(rows, mode, o, now);
    });

    const holdDeadline = (o: OrderListItem) =>
      o.heldUntil ? new Date(o.heldUntil).getTime() : Number.POSITIVE_INFINITY;

    // Sao chép trước khi sắp: sort() đổi tại chỗ, mà `orders` là dữ
    // liệu dùng chung cho mấy ô số liệu phía trên.
    return [...list].sort((a, b) => {
      switch (sort) {
        case "oldest":
          return a.createdAt.localeCompare(b.createdAt);
        case "expiring":
          return holdDeadline(a) - holdDeadline(b);
        case "amountDesc":
          return Number(b.totalAmount) - Number(a.totalAmount);
        case "amountAsc":
          return Number(a.totalAmount) - Number(b.totalAmount);
        default:
          return b.createdAt.localeCompare(a.createdAt);
      }
    });
  }, [orders, rows, mode, now, query, sort]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / rowsPerPage));

  // Kẹp trang về khoảng hợp lệ ngay khi render thay vì sửa bằng effect:
  // lọc xong còn 3 đơn mà đang đứng ở trang 5 thì bảng trắng trơn, và
  // một effect sửa lại sẽ gây thêm một vòng render.
  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * rowsPerPage;
  const visible = filtered.slice(start, start + rowsPerPage);

  const count = (pred: (o: OrderListItem) => boolean) => orders.filter(pred).length;

  const stats = [
    {
      label: "Tổng đơn hàng",
      value: orders.length,
      note: "200 đơn gần nhất",
      tone: styles.toneAll,
      icon: ClipboardList,
      status: null,
    },
    {
      label: "Đơn nháp",
      value: count((o) => o.status === "DRAFT"),
      note: "Đang giữ tồn, chờ khách",
      tone: styles.toneDraft,
      icon: FileText,
      status: "DRAFT",
    },
    {
      label: "Chờ xác nhận",
      value: count((o) => o.status === "PENDING_CONFIRMATION"),
      note: "Khách đã mở link",
      tone: styles.toneWaiting,
      icon: Clock,
      status: "PENDING_CONFIRMATION",
    },
    {
      label: "Đã xác nhận",
      value: count((o) => o.status === "CONFIRMED"),
      note: "Đủ địa chỉ giao hàng",
      tone: styles.toneConfirmed,
      icon: CheckCircle2,
      status: "CONFIRMED",
    },
    {
      label: "Đã thanh toán",
      value: count((o) => o.paymentStatus === "PAID"),
      note: "Chuyển khoản và COD",
      tone: styles.tonePaid,
      icon: Wallet,
      status: null,
    },
    {
      label: "Đang đóng gói",
      value: count((o) => o.status === "PROCESSING"),
      note: "Chờ bàn giao vận chuyển",
      tone: styles.tonePacking,
      icon: Package,
      status: "PROCESSING",
    },
    {
      label: "Hoàn thành",
      value: count((o) => o.status === "COMPLETED"),
      note: "Hàng đã rời kho",
      tone: styles.toneDone,
      icon: PackageCheck,
      status: "COMPLETED",
    },
  ];

  const conditionCount = countConditions(rows);

  // Đóng popup khi bấm ra ngoài hoặc bấm Esc — nếu không, bảng lọc che
  // mất danh sách và người dùng phải bấm đúng lại cái nút mới đóng được.
  const filterRef = useCloseOnOutsideClick(filterOpen, () => setFilterOpen(false));
  const refSort = useCloseOnOutsideClick(sortOpen, () => setSortOpen(false));

  /** Bấm một thẻ số liệu là đặt luôn điều kiện trạng thái tương ứng. */
  function filterByStatus(status: string) {
    const previous = rows.find((r) => r.field === "status");
    const chosen = previous?.values.length === 1 && previous.values[0] === status;

    setPage(1);
    if (chosen) {
      setRows(rows.filter((r) => r.field !== "status"));
      return;
    }
    const freshId = { ...newRow("status"), values: [status] };
    setRows(previous ? rows.map((r) => (r.field === "status" ? freshId : r)) : [...rows, freshId]);
  }

  function isStatusSelected(status: string) {
    const r = rows.find((x) => x.field === "status");
    return r?.op === "is" && r.values.length === 1 && r.values[0] === status;
  }

  /** Export the filtered, sorted set, including rows on other pages. */
  async function exportExcel() {
    setActionError(null);
    try {
      await downloadXlsx("don-hang", "Đơn hàng", filtered, [
        { header: "Mã đơn", value: (o) => o.orderCode },
        {
          header: "Trạng thái",
          value: (o) => orderStatuses[o.status]?.label ?? o.status,
        },
        { header: "Nguồn", value: (o) => orderSources[o.source] ?? o.source },
        { header: "Người nhận", value: (o) => o.recipientName ?? "" },
        { header: "Điện thoại", value: (o) => o.recipientPhone ?? "", minWidth: 18 },
        { header: "Số dòng hàng", value: (o) => o.itemCount, kind: "number" },
        { header: "Tổng tiền (₫)", value: (o) => o.totalAmount, kind: "money" },
        {
          header: "Thanh toán",
          value: (o) =>
            o.paymentStatus === "PAID"
              ? "Đã thu"
              : o.paymentStatus
                ? "Chờ thu"
                : "Chưa tạo",
        },
        { header: "Chặn COD", value: (o) => (o.codBlocked ? "Có" : "") },
        {
          header: "Hạn giữ hàng",
          value: (o) => o.heldUntil ? formatDateTime(o.heldUntil) : "",
          minWidth: 20,
        },
        { header: "Tạo lúc", value: (o) => formatDateTime(o.createdAt), minWidth: 20 },
      ]);
    } catch {
      setActionError("Không tạo được tệp Excel. Vui lòng thử lại.");
    }
  }

  /**
   * In phiếu giao cho những đơn đang hiển thị.
   *
   * Phải tải chi tiết từng đơn vì danh sách không có địa chỉ và dòng
   * hàng — hai thứ người đóng gói cần nhất.
   */
  async function printBatch() {
    setActionError(null);
    const canIn = filtered.slice(0, PRINT_LIMIT);
    if (canIn.length === 0) return;

    setPrinting(`0/${canIn.length}`);
    try {
      const detail = await loadDetails(
        canIn.map((o) => o.orderCode),
        (done, sum) => setPrinting(`${done}/${sum}`),
      );
      if (detail.length === 0) {
        throw new Error("Không tải được phiếu nào");
      }
      setPrintSlips(detail);
      // Đợi React vẽ xong khu vực phiếu rồi mới gọi hộp thoại in,
      // nếu không trình duyệt chụp một trang còn trống.
      setTimeout(moHopThoaiIn, 60);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setPrinting(null);
    }
  }

  return (
    <>
      <div className={styles.head}>
        <div>
          <div className={styles.titleRow}>
            <h1 className={styles.title}>
              {livestreamId ? "Đơn hàng của phiên live" : "Quản lý Đơn hàng Livestream"}
            </h1>
            {/* Phản ánh tình trạng gọi API thật, không phải nhãn trang trí:
                một chấm luôn xanh bất kể thực tế còn tệ hơn không có. */}
            <span
              className={`${styles.pill} ${error ? styles.pillDown : styles.pillOk}`}
            >
              <span className={styles.dot} aria-hidden="true" />
              {error ? "Mất kết nối dịch vụ" : "Dữ liệu trực tiếp"}
            </span>
          </div>
          {livestreamId ? (
            <div className={styles.session} data-testid="session-filter">
              <p className={styles.subtitle}>
                Phiên:{" "}
                <strong>
                  {sessionTitle ||
                    (sessionLoading ? "Đang tải tên phiên…" : "Không tải được tên phiên")}
                </strong>
                {orders.length >= LOAD_LIMIT &&
                  ` · đang hiện ${LOAD_LIMIT} đơn mới nhất`}
              </p>
              <div className={styles.sessionLinks}>
                <Link href={`/admin/livestream/${livestreamId}`}>
                  <ArrowLeft size={14} aria-hidden="true" /> Về trang phiên
                </Link>
                <Link href="/admin/orders">Xem tất cả đơn</Link>
              </div>
            </div>
          ) : (
            <p className={styles.subtitle}>
              Đơn chốt từ bình luận trong phiên live, kèm thời gian còn lại của
              lượt giữ hàng và tình trạng thu tiền.
            </p>
          )}
        </div>

        <div className={styles.headActions}>
          <Button
            variant="secondary"
            onClick={exportExcel}
            disabled={filtered.length === 0}
            title={
              filtered.length === 0
                ? "Không có đơn nào để xuất"
                : `Xuất ${filtered.length} đơn đang hiển thị`
            }
          >
            <Download size={17} aria-hidden="true" /> Xuất Excel (
            {filtered.length})
          </Button>
          <Button
            variant="secondary"
            onClick={printBatch}
            disabled={filtered.length === 0 || printing !== null}
            title={
              filtered.length > PRINT_LIMIT
                ? `Chỉ in ${PRINT_LIMIT} đơn đầu tiên`
                : undefined
            }
          >
            <Printer size={17} aria-hidden="true" />{" "}
            {printing
              ? `Đang chuẩn bị ${printing}…`
              : `In hàng loạt (${Math.min(filtered.length, PRINT_LIMIT)})`}
          </Button>
          <Button onClick={reload} disabled={refreshing}>
            <RefreshCw size={17} aria-hidden="true" />{" "}
            {refreshing ? "Đang tải…" : "Làm mới dữ liệu"}
          </Button>
        </div>
      </div>

      {actionError && (
        <div className="notice notice-danger" role="alert">
          <h3>Không thực hiện được</h3>
          <p>{actionError}</p>
        </div>
      )}

      <div className={styles.stats}>
        {stats.map((s) => {
          const Icon = s.icon;
          const clickable = s.status !== null;
          const chosen = clickable && isStatusSelected(s.status);
          const content = (
            <>
              <div className={styles.statHead}>
                <p className={styles.statLabel}>{s.label}</p>
                <Icon size={16} aria-hidden="true" className={s.tone} />
              </div>
              <strong className={`${styles.statValue} ${s.tone}`}>
                {s.value.toLocaleString("vi-VN")}
                <span className={styles.statUnit}>đơn</span>
              </strong>
              <p className={styles.statNote}>{s.note}</p>
            </>
          );

          return clickable ? (
            <button
              key={s.label}
              type="button"
              className={`${styles.stat} ${chosen ? styles.statActive : ""}`}
              aria-pressed={chosen}
              onClick={() => filterByStatus(s.status)}
            >
              {content}
            </button>
          ) : (
            <div key={s.label} className={styles.stat}>
              {content}
            </div>
          );
        })}
      </div>

      <div className={styles.toolbar}>
        <div className={styles.search}>
          <Search size={16} aria-hidden="true" className={styles.searchIcon} />
          <input
            className={styles.searchInput}
            type="search"
            aria-label="Tìm đơn hàng"
            placeholder="Tìm theo mã đơn, tên người nhận hoặc số điện thoại…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
        </div>

        <div className={styles.anchor} ref={refSort}>
          <button
            type="button"
            className={styles.iconBtn}
            aria-expanded={sortOpen}
            aria-label="Sắp xếp danh sách"
            onClick={() => setSortOpen((v) => !v)}
          >
            <ArrowUpDown size={16} aria-hidden="true" />
          </button>
          {sortOpen && (
            <div className={styles.sortMenu} role="menu">
              {SORT_OPTIONS.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  role="menuitem"
                  className={`${styles.sortItem} ${
                    sort === s.key ? styles.sortItemOn : ""
                  }`}
                  onClick={() => {
                    setSort(s.key);
                    setSortOpen(false);
                    setPage(1);
                  }}
                >
                  <Check
                    size={14}
                    aria-hidden="true"
                    style={{ opacity: sort === s.key ? 1 : 0 }}
                  />
                  {s.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className={styles.anchor} ref={filterRef}>
          <button
            type="button"
            className={`${styles.iconBtn} ${conditionCount > 0 ? styles.iconBtnOn : ""}`}
            aria-expanded={filterOpen}
            onClick={() => setFilterOpen((v) => !v)}
          >
            <Filter size={16} aria-hidden="true" />
            Bộ lọc
            {conditionCount > 0 && (
              <span className={styles.count}>{conditionCount}</span>
            )}
          </button>

          {filterOpen && (
            <div className={styles.pop}>
              <OrderFilterBuilder
                rows={rows}
                mode={mode}
                onRowsChange={(r) => {
                  setRows(r);
                  setPage(1);
                }}
                onModeChange={(m) => {
                  setMode(m);
                  setPage(1);
                }}
                onReset={() => {
                  setRows(defaultRows());
                  setPage(1);
                }}
                result={filtered.length}
              />
            </div>
          )}
        </div>
      </div>

      <div className={styles.panel}>
        {loading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState
            action={
              <Button variant="secondary" onClick={reload}>
                Thử lại
              </Button>
            }
          />
        ) : filtered.length ? (
          <div className="table-wrap">
            <table className={`data-table ${zebra.zebra}`}>
              <caption className="sr-only">
                Đơn hàng phát sinh từ phiên livestream
              </caption>
              <thead>
                <tr>
                  <th scope="col">Mã đơn</th>
                  <th scope="col">Người nhận</th>
                  <th scope="col" className="col-secondary">Số dòng hàng</th>
                  <th scope="col" className="num">Tổng tiền</th>
                  <th scope="col">Thanh toán</th>
                  <th scope="col">Trạng thái</th>
                  <th scope="col" className="num">Giữ hàng</th>
                  <th scope="col" className="num">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((order) => (
                  <OrderRow key={order.id} order={order} now={now} />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title="Chưa có đơn nào"
            description={
              countConditions(rows) > 0
                ? "Không đơn nào khớp bộ lọc. Thử bỏ bớt điều kiện."
                : "Chờ khách chốt đơn trong phiên."
            }
          />
        )}

        {!loading && !error && filtered.length > 0 && (
          <div className={styles.pager}>
            <span className={styles.pagerInfo}>
              Hiện {start + 1}–{start + visible.length} trong{" "}
              <strong>{filtered.length}</strong> đơn
            </span>

            <label className={styles.perPage}>
              Mỗi trang
              <select
                className={styles.perPageSelect}
                aria-label="Số dòng mỗi trang"
                value={rowsPerPage}
                onChange={(e) => {
                  setRowsPerPage(Number(e.target.value));
                  setPage(1);
                }}
              >
                {[10, 20, 50, 100].map((n) => (
                  <option key={n} value={n}>
                    {n} dòng
                  </option>
                ))}
              </select>
            </label>

            <nav className={styles.pages} aria-label="Phân trang">
              <button
                type="button"
                className={styles.page}
                aria-label="Trang trước"
                disabled={currentPage === 1}
                onClick={() => setPage(currentPage - 1)}
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </button>

              {pageList(currentPage, totalPages).map((t, i) =>
                t === "gap" ? (
                  <span key={`gap-${i}`} className={styles.gap} aria-hidden="true">
                    …
                  </span>
                ) : (
                  <button
                    key={t}
                    type="button"
                    className={`${styles.page} ${
                      t === currentPage ? styles.pageOn : ""
                    }`}
                    aria-label={`Trang ${t}`}
                    aria-current={t === currentPage ? "page" : undefined}
                    onClick={() => setPage(t)}
                  >
                    {t}
                  </button>
                ),
              )}

              <button
                type="button"
                className={styles.page}
                aria-label="Trang sau"
                disabled={currentPage === totalPages}
                onClick={() => setPage(currentPage + 1)}
              >
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </nav>
          </div>
        )}
      </div>

      <PrintableOrders orders={printSlips} />
    </>
  );
}

function OrderRow({ order, now }: { order: OrderListItem; now: number }) {
  const remaining = now ? secondsLeft(order.heldUntil, now) : null;
  const meta = orderStatuses[order.status] ?? {
    label: order.status,
    tone: "neutral",
  };
  const cancelled = !NOT_CANCELLABLE.includes(order.status);

  return (
    <tr>
      <td>
        <strong>{order.orderCode}</strong>
        <p className="muted">{orderSources[order.source] ?? order.source}</p>
      </td>
      <td>
        {/* Đơn nháp chưa qua bước xác nhận nên chưa có thông tin người nhận. */}
        <strong>{order.recipientName ?? "Chưa có"}</strong>
        <p className="muted">{order.recipientPhone ?? "—"}</p>
      </td>
      <td className="col-secondary">{order.itemCount} mã</td>
      <td className="num">
        <strong>{formatMoney(Number(order.totalAmount))}</strong>
      </td>
      <td>
        {order.paymentStatus ? (
          <Badge tone={order.paymentStatus === "PAID" ? "success" : "warning"}>
            {order.paymentStatus === "PAID" ? "Đã thu" : "Chờ thu"}
          </Badge>
        ) : (
          <span className="muted">Chưa tạo</span>
        )}
        {order.codBlocked ? (
          <p className="muted" title="Khách có lịch sử bỏ đơn">
            Không cho COD
          </p>
        ) : null}
      </td>
      <td>
        <Badge tone={meta.tone}>{meta.label}</Badge>
      </td>
      <td className="num">
        {remaining === null ? (
          <span className="muted">—</span>
        ) : (
          <span className="countdown" data-urgent={remaining < 60}>
            {formatCountdown(remaining)}
          </span>
        )}
      </td>
      <td className="num">
        <div className="row-actions">
          <Link
            className="row-action"
            href={`/shop/orders/${order.orderCode}`}
            title={`Xem chi tiết đơn ${order.orderCode}`}
          >
            <Eye size={16} aria-hidden="true" />
            {/* Tên khả truy cập phải nêu rõ đơn nào — mọi dòng cùng
                đọc là "Xem chi tiết" thì không phân biệt được. */}
            <span className="sr-only">Xem chi tiết đơn {order.orderCode}</span>
          </Link>
          {/* Đơn đã giao, đã huỷ hoặc đã hết hạn thì không còn gì để
              huỷ. Bày nút ra là mời người dùng bấm vào một việc chắc
              chắn thất bại. */}
          {cancelled && (
            <Link
              className="row-action"
              href={`/shop/orders/${order.orderCode}#huy-don`}
              title={`Hủy đơn ${order.orderCode}`}
            >
              <XCircle size={16} aria-hidden="true" />
              <span className="sr-only">Hủy đơn {order.orderCode}</span>
            </Link>
          )}
        </div>
      </td>
    </tr>
  );
}

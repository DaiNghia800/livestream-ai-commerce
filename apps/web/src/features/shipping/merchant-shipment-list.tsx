"use client";

/**
 * Màn quản lý vận chuyển.
 *
 * Ba việc shop làm mỗi ngày, nên ba việc đó phải bấm được từ một chỗ:
 * xem đơn nào chờ hãng tới lấy, đơn nào đang trễ, và đơn nào hãng đã
 * giao xong mà tiền chưa về.
 *
 * Bốn thẻ thống kê CŨNG LÀ bộ lọc — bấm vào thẻ là lọc theo nhóm đó.
 * Đặt số và bộ lọc tách rời nhau thì người dùng nhìn thấy "12 đơn
 * trễ" rồi phải tự đi tìm chúng ở đâu.
 */

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CircleDollarSign,
  Download,
  ListFilter,
  PackageCheck,
  RefreshCw,
  Truck,
  Warehouse,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "@/components/feedback/states";
import { downloadXlsx } from "@/lib/export-xlsx";
import { formatDateTime, formatMoney } from "@/lib/format";
import { shippingApi, type ShipmentListItem } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import {
  CommerceListToolbar,
  CommercePager,
  defaultFilterRows,
  matchesFilters,
  type ListFilterField,
  type ListFilterRow,
  type MatchMode,
  type SortOption,
} from "@/features/shared/commerce-list-controls";
import zebra from "@/styles/zebra-table.module.css";
import { carrierLabels, shipmentStatuses, carrierName } from "./labels";
import styles from "./shipment-list.module.css";

/** Bốn nhóm việc, cũng là bốn thẻ thống kê ở đầu trang. */
const GROUPS = {
  cholay: {
    label: "Chờ lấy hàng",
    icon: Warehouse,
    tone: styles.toneWaiting,
    note: "Hãng chưa tới lấy",
    status: ["CREATED", "REQUESTED"],
  },
  dangdi: {
    label: "Đang vận chuyển",
    icon: Truck,
    tone: styles.toneMoving,
    note: "Trên đường tới khách",
    status: ["PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY"],
  },
  done: {
    label: "Giao thành công",
    icon: PackageCheck,
    tone: styles.toneDone,
    note: "Khách đã nhận hàng",
    status: ["DELIVERED"],
  },
  canchuy: {
    label: "Cần chú ý",
    icon: AlertTriangle,
    tone: styles.toneBad,
    note: "Giao hụt, hoàn về, bị từ chối",
    status: ["FAILED", "RETURNING", "RETURNED", "REJECTED"],
  },
} as const;

type GroupKey = keyof typeof GROUPS;

const SORT_OPTIONS = [
  { key: "newest", label: "Mới nhất trước" },
  { key: "oldest", label: "Cũ nhất trước" },
  { key: "codDesc", label: "Thu hộ cao → thấp" },
  { key: "codAsc", label: "Thu hộ thấp → cao" },
  { key: "feeDesc", label: "Cước cao → thấp" },
] as const satisfies SortOption<string>[];

type SortKey = (typeof SORT_OPTIONS)[number]["key"];

const SHIPMENT_FIELDS: ListFilterField<ShipmentListItem>[] = [
  {
    key: "status",
    label: "Trạng thái",
    icon: ListFilter,
    kind: "multi",
    options: Object.entries(shipmentStatuses).map(([value, meta]) => ({ value, label: meta.label })),
    pick: (shipment) => shipment.status,
  },
  {
    key: "carrier",
    label: "Đơn vị vận chuyển",
    icon: Truck,
    kind: "multi",
    options: Object.entries(carrierLabels).map(([value, label]) => ({ value, label })),
    pick: (shipment) => shipment.carrier,
  },
  {
    key: "cod",
    label: "Tiền thu hộ",
    icon: CircleDollarSign,
    kind: "range",
    pick: (shipment) => Number(shipment.codAmount),
  },
  {
    key: "fee",
    label: "Cước vận chuyển",
    icon: CircleDollarSign,
    kind: "range",
    pick: (shipment) => Number(shipment.feeActual ?? shipment.feeQuoted ?? 0),
  },
  {
    key: "weight",
    label: "Cân nặng (g)",
    icon: Warehouse,
    kind: "range",
    pick: (shipment) => shipment.weightGram,
  },
];

export function MerchantShipmentList() {
  const { data, loading, error, refreshing, reload } = useApi(
    () => shippingApi.list({ limit: 200 }),
    [],
  );
  const { data: carriers } = useApi(() => shippingApi.carriers(), []);

  const shipments = useMemo(() => data ?? [], [data]);
  const hangs = useMemo(() => carriers ?? [], [carriers]);

  const [keyword, setKeyword] = useState("");
  const [sort, setSort] = useState<SortKey>("newest");
  const [rows, setRows] = useState<ListFilterRow[]>(() => defaultFilterRows(["status", "carrier"]));
  const [mode, setMode] = useState<MatchMode>("ALL");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [exportError, setExportError] = useState<string | null>(null);

  const count = useMemo(() => {
    const d: Record<GroupKey, number> = {
      cholay: 0,
      dangdi: 0,
      done: 0,
      canchuy: 0,
    };
    for (const v of shipments) {
      for (const k of Object.keys(GROUPS) as GroupKey[]) {
        if ((GROUPS[k].status as readonly string[]).includes(v.status)) {
          d[k] += 1;
        }
      }
    }
    return d;
  }, [shipments]);

  const filtered = useMemo(() => {
    const tk = keyword.trim().toLowerCase();
    const result = shipments.filter((shipment) => {
      const searchMatches = !tk || [
        shipment.trackingCode,
        shipment.orderCode,
        shipment.recipientName,
        shipment.clientOrderCode,
      ].filter(Boolean).some((value) => String(value).toLowerCase().includes(tk));
      return searchMatches && matchesFilters(shipment, rows, mode, SHIPMENT_FIELDS);
    });
    return [...result].sort((a, b) => {
      switch (sort) {
        case "oldest": return a.createdAt.localeCompare(b.createdAt);
        case "codDesc": return Number(b.codAmount) - Number(a.codAmount);
        case "codAsc": return Number(a.codAmount) - Number(b.codAmount);
        case "feeDesc": return Number(b.feeActual ?? b.feeQuoted ?? 0) - Number(a.feeActual ?? a.feeQuoted ?? 0);
        default: return b.createdAt.localeCompare(a.createdAt);
      }
    });
  }, [shipments, keyword, rows, mode, sort]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  // Lọc xong có thể còn ít trang hơn trang đang đứng; kẹp lại thay vì
  // để người dùng nhìn một bảng trống không hiểu vì sao.
  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * pageSize;
  const onPage = filtered.slice(start, start + pageSize);

  async function exportExcel() {
    setExportError(null);
    try {
      await downloadXlsx("van-don", "Vận đơn", filtered, [
        { header: "Mã vận đơn", value: (v) => v.trackingCode ?? "" },
        { header: "Mã đơn", value: (v) => v.orderCode },
        { header: "Người nhận", value: (v) => v.recipientName ?? "" },
        { header: "Hãng", value: (v) => carrierName(v.carrier, v.serviceCode) },
        {
          header: "Trạng thái",
          value: (v) => shipmentStatuses[v.status]?.label ?? v.status,
        },
        { header: "Thu hộ (₫)", value: (v) => v.codAmount, kind: "money" },
        { header: "Cước báo giá (₫)", value: (v) => v.feeQuoted, kind: "money" },
        { header: "Cước thực tế (₫)", value: (v) => v.feeActual, kind: "money" },
        { header: "Cân nặng (g)", value: (v) => v.weightGram, kind: "number" },
        { header: "Tạo lúc", value: (v) => formatDateTime(v.createdAt), minWidth: 20 },
      ]);
    } catch {
      setExportError("Không tạo được tệp Excel. Vui lòng thử lại.");
    }
  }

  if (loading) return <LoadingState />;
  if (error) {
    return (
      <div className={styles.page}>
        <ErrorState action={<Button onClick={reload}>Thử lại</Button>} />
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <div>
          <div className={styles.titleRow}>
            <h1 className={styles.title}>Vận chuyển</h1>
            {refreshing && <Badge tone="neutral">Đang làm mới…</Badge>}
          </div>
          <p className={styles.subtitle}>
            Đẩy đơn sang hãng, theo dõi hành trình và đối soát tiền thu hộ.
            Trạng thái tự cập nhật khi hãng báo về.
          </p>
        </div>
        <div className={styles.headActions}>
          <Button variant="secondary" onClick={exportExcel} disabled={!filtered.length}>
            <Download size={16} /> Xuất Excel ({filtered.length})
          </Button>
          <Button variant="secondary" onClick={reload}>
            <RefreshCw size={16} /> Làm mới
          </Button>
        </div>
      </header>
      {exportError && <p role="alert">{exportError}</p>}

      {/* Tình trạng từng hãng. Hiện ngay đầu trang vì "đẩy đơn không
          được" gần như luôn là do hãng chưa khai khoá. */}
      {hangs.length > 0 && (
        <div className={styles.carriers}>
          {hangs.map((h) => (
            <span
              key={h.name}
              className={`${styles.carrierChip} ${h.ready ? styles.carrierOn : ""}`}
              title={
                h.ready
                  ? "Đã khai khoá, đẩy đơn được"
                  : `Chưa khai: ${h.missing.join(", ")}`
              }
            >
              <span className={`${styles.dot} ${h.ready ? styles.dotOn : ""}`} />
              {h.label}
            </span>
          ))}
        </div>
      )}

      <div className={styles.stats}>
        {(Object.keys(GROUPS) as GroupKey[]).map((k) => {
          const n = GROUPS[k];
          const Icon = n.icon;
          const statusRow = rows.find((row) => row.field === "status");
          const activeGroup = statusRow?.op === "is"
            && statusRow.values.length === n.status.length
            && n.status.every((status) => statusRow.values.includes(status));
          return (
            <button
              key={k}
              type="button"
              className={`${styles.stat} ${n.tone} ${
                activeGroup ? styles.statActive : ""
              }`}
              onClick={() => {
                setRows((current) => {
                  const other = current.filter((row) => row.field !== "status");
                  return activeGroup ? other : [...other, {
                    id: `status-${k}`,
                    field: "status",
                    op: "is",
                    values: [...n.status],
                    from: "",
                    to: "",
                  }];
                });
                setPage(1);
              }}
              aria-pressed={activeGroup}
            >
              <span className={styles.statHead}>
                <Icon size={14} /> {n.label}
              </span>
              <span className={styles.statValue}>{count[k]}</span>
              <span className={styles.statNote}>{n.note}</span>
            </button>
          );
        })}
      </div>

      <p className={styles.subtitle}>Tìm và lọc trong tối đa 200 vận đơn gần nhất đã tải.</p>
      <CommerceListToolbar
        query={keyword}
        onQueryChange={(value) => { setKeyword(value); setPage(1); }}
        searchLabel="Tìm vận đơn"
        placeholder="Tìm mã vận đơn, mã đơn hoặc tên khách…"
        sort={sort}
        sortOptions={SORT_OPTIONS}
        onSortChange={(value) => { setSort(value); setPage(1); }}
        fields={SHIPMENT_FIELDS}
        rows={rows}
        mode={mode}
        onRowsChange={(value) => { setRows(value); setPage(1); }}
        onModeChange={(value) => { setMode(value); setPage(1); }}
        resultCount={filtered.length}
        itemLabel="vận đơn"
      />

      <div className={styles.panel}>
        {onPage.length === 0 ? (
          <EmptyState
            title={shipments.length ? "Không có vận đơn khớp" : "Chưa có vận đơn nào"}
            description={shipments.length ? "Thử đổi từ khóa hoặc đặt lại bộ lọc." : "Vào một đơn đã xác nhận rồi bấm Tạo vận đơn."}
          />
        ) : (
          <>
            <div className={styles.scroll}>
              <table className={`${styles.table} ${zebra.zebra}`}>
                <thead>
                  <tr>
                    <th>Mã vận đơn</th>
                    <th>Người nhận</th>
                    <th>Hãng</th>
                    <th className={styles.num}>Thu hộ</th>
                    <th className={styles.num}>Cước</th>
                    <th>Trạng thái</th>
                    <th>Cập nhật</th>
                  </tr>
                </thead>
                <tbody>
                  {onPage.map((v) => (
                    <tr key={v.id}>
                      <td>
                        <Link className={styles.code} href={`/shop/shipping/${v.id}`}>
                          {v.trackingCode ?? "chưa có mã"}
                        </Link>
                        <span className={styles.sub}>{v.orderCode}</span>
                      </td>
                      <td>
                        {v.recipientName ?? "—"}
                        {v.deliveryAttempt > 0 && (
                          <span className={styles.sub}>
                            đã giao hụt {v.deliveryAttempt} lần
                          </span>
                        )}
                      </td>
                      <td>{carrierName(v.carrier, v.serviceCode)}</td>
                      <td className={styles.num}>
                        {Number(v.codAmount) > 0 ? (
                          formatMoney(Number(v.codAmount))
                        ) : (
                          <span className={styles.waiting}>đã trả trước</span>
                        )}
                      </td>
                      <td className={styles.num}>
                        {formatMoney(Number(v.feeActual ?? v.feeQuoted ?? 0))}
                        {/* Hãng cân lại rồi sửa cước — phần chênh shop
                            chịu, nên phải hiện ra */}
                        {v.feeActual &&
                          v.feeQuoted &&
                          v.feeActual !== v.feeQuoted && (
                            <span className={styles.diff}>
                              lệch{" "}
                              {formatMoney(
                                Number(v.feeActual) - Number(v.feeQuoted),
                              )}
                            </span>
                          )}
                      </td>
                      <td>
                        <Badge tone={shipmentStatuses[v.status]?.tone ?? "neutral"}>
                          {shipmentStatuses[v.status]?.label ?? v.status}
                        </Badge>
                      </td>
                      <td>
                        {v.lastSyncedAt ? (
                          formatDateTime(v.lastSyncedAt)
                        ) : (
                          <span className={styles.waiting}>chưa đồng bộ</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <CommercePager
              page={currentPage}
              pageSize={pageSize}
              total={filtered.length}
              itemLabel="vận đơn"
              onPageChange={setPage}
              onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
            />
          </>
        )}
      </div>
    </div>
  );
}

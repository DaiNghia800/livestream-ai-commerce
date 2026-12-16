"use client";

/**
 * Bộ dựng điều kiện lọc đơn hàng.
 *
 * Mỗi dòng là một điều kiện: TRƯỜNG · PHÉP SO · GIÁ TRỊ. Thêm bớt
 * được, và chọn khớp TẤT CẢ hay BẤT KỲ.
 *
 * Vì sao không dùng vài ô select rời như trước: giữa phiên live shop
 * hỏi những câu ghép, kiểu "đơn đã xác nhận NHƯNG chưa tạo khoản thu"
 * hoặc "đơn trên 500k đang giữ tồn". Mấy ô rời chỉ trả lời được câu
 * một vế.
 *
 * Toàn bộ việc lọc chạy TRÊN TRÌNH DUYỆT, trên lô đơn đã tải. API chỉ
 * lọc được theo trạng thái và nguồn, không đủ cho bộ dựng này — và
 * đẩy từng tổ hợp xuống server thì mỗi lần sửa một điều kiện lại phải
 * chờ mạng.
 */

import { useEffect, useRef, useState } from "react";
import {
  Check,
  CircleDollarSign,
  Clock,
  ListFilter,
  Minus,
  Plus,
  RotateCcw,
  Tag,
  Truck,
  Wallet,
} from "lucide-react";
import type { OrderListItem } from "@/lib/api";
import { orderSources, orderStatuses, type OrderStatusKey } from "./labels";
import styles from "./order-filter-builder.module.css";

export type MatchMode = "ALL" | "ANY";

export interface FilterRow {
  id: string;
  field: FieldKey;
  op: string;
  /** Danh sách giá trị đã chọn (kiểu `multi`). */
  values: string[];
  /** Hai đầu khoảng (kiểu `range`) hoặc chuỗi tìm (kiểu `text`). */
  from: string;
  to: string;
}

export type FieldKey =
  | "status"
  | "payment"
  | "source"
  | "hold"
  | "total"
  | "cod";

type FieldKind = "multi" | "range";

interface FieldDef {
  key: FieldKey;
  label: string;
  icon: typeof Tag;
  kind: FieldKind;
  /** Phép so cho phép, nhãn hiển thị theo thứ tự. */
  ops: Array<{ value: string; label: string }>;
  options?: Array<{ value: string; label: string }>;
  /** Giá trị của đơn ứng với trường này, để so sánh. */
  pick?: (o: OrderListItem, now: number) => string | number | null;
}

const IS_OPERATORS = [
  { value: "is", label: "là" },
  { value: "isNot", label: "không phải" },
];

const statusOptions = (Object.keys(orderStatuses) as OrderStatusKey[]).map((k) => ({
  value: k,
  label: orderStatuses[k].label,
}));

export const FIELDS: FieldDef[] = [
  {
    key: "status",
    label: "Trạng thái đơn",
    icon: ListFilter,
    kind: "multi",
    ops: IS_OPERATORS,
    options: statusOptions,
    pick: (o) => o.status,
  },
  {
    key: "payment",
    label: "Thanh toán",
    icon: Wallet,
    kind: "multi",
    ops: IS_OPERATORS,
    options: [
      { value: "PAID", label: "Đã thu đủ" },
      { value: "PENDING", label: "Chưa thu đủ" },
      { value: "NONE", label: "Chưa tạo khoản thu" },
    ],
    // Đơn chưa có khoản thu trả về null — quy về "NONE" để so được.
    pick: (o) => o.paymentStatus ?? "NONE",
  },
  {
    key: "source",
    label: "Nguồn đơn",
    icon: Tag,
    kind: "multi",
    ops: IS_OPERATORS,
    options: Object.entries(orderSources).map(([value, label]) => ({
      value,
      label,
    })),
    pick: (o) => o.source,
  },
  {
    key: "hold",
    label: "Giữ hàng",
    icon: Clock,
    kind: "multi",
    ops: IS_OPERATORS,
    options: [
      { value: "HOLDING", label: "Đang giữ tồn" },
      { value: "EXPIRING", label: "Còn dưới 1 phút" },
      { value: "NONE", label: "Không giữ tồn" },
    ],
    pick: (o, now) => {
      if (!o.heldUntil) return "NONE";
      const secondsLeft = (new Date(o.heldUntil).getTime() - now) / 1000;
      return secondsLeft < 60 ? "EXPIRING" : "HOLDING";
    },
  },
  {
    key: "total",
    label: "Tổng tiền",
    icon: CircleDollarSign,
    kind: "range",
    ops: [{ value: "between", label: "trong khoảng" }],
    pick: (o) => Number(o.totalAmount),
  },
  {
    key: "cod",
    label: "Thu hộ COD",
    icon: Truck,
    kind: "multi",
    ops: IS_OPERATORS,
    options: [
      { value: "BLOCKED", label: "Bị chặn" },
      { value: "ALLOWED", label: "Được phép" },
    ],
    pick: (o) => (o.codBlocked ? "BLOCKED" : "ALLOWED"),
  },
];

/**
 * Bốn điều kiện mở sẵn khi mở bảng lọc.
 *
 * Mở ra trống trơn thì người dùng phải đoán có những gì lọc được rồi
 * mới bấm thêm từng cái. Bốn trường hay dùng nhất bày sẵn, chưa chọn
 * giá trị nên chưa lọc gì — thừa thì bấm dấu trừ để bỏ.
 */
export const DEFAULT_FIELDS: FieldKey[] = ["status", "payment", "source", "hold"];

export function defaultRows(): FilterRow[] {
  return DEFAULT_FIELDS.map(newRow);
}

export function fieldDef(key: FieldKey): FieldDef {
  return FIELDS.find((f) => f.key === key)!;
}

export function newRow(field: FieldKey): FilterRow {
  const def = fieldDef(field);
  return {
    id: `${field}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    field,
    op: def.ops[0].value,
    values: [],
    from: "",
    to: "",
  };
}

/**
 * Một điều kiện có đang "có hiệu lực" không.
 *
 * Dòng vừa thêm mà chưa chọn giá trị thì BỎ QUA thay vì cho ra kết quả
 * rỗng — nếu không, mỗi lần bấm thêm điều kiện là bảng trắng xoá và
 * người dùng tưởng mình làm hỏng.
 */
function isActive(row: FilterRow): boolean {
  const def = fieldDef(row.field);
  if (def.kind === "multi") return row.values.length > 0;
  return row.from !== "" || row.to !== "";
}

function match(row: FilterRow, order: OrderListItem, now: number): boolean {
  const def = fieldDef(row.field);
  const value = def.pick!(order, now);

  if (def.kind === "range") {
    const num = Number(value);
    if (row.from !== "" && num < Number(row.from)) return false;
    if (row.to !== "" && num > Number(row.to)) return false;
    return true;
  }

  const matches = row.values.includes(String(value));
  return row.op === "isNot" ? !matches : matches;
}

/** Áp toàn bộ điều kiện lên một đơn. */
export function applyFilters(
  rows: FilterRow[],
  mode: MatchMode,
  order: OrderListItem,
  now: number,
): boolean {
  const valid = rows.filter(isActive);
  if (valid.length === 0) return true;
  return mode === "ALL"
    ? valid.every((r) => match(r, order, now))
    : valid.some((r) => match(r, order, now));
}

export function countConditions(rows: FilterRow[]): number {
  return rows.filter(isActive).length;
}

// ── Giao diện ───────────────────────────────────────────────────────

/** Đóng popover khi bấm ra ngoài hoặc bấm Esc. */
export function useCloseOnOutsideClick(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const onOutsideClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };

    document.addEventListener("mousedown", onOutsideClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onOutsideClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, close]);

  return ref;
}

function MultiSelect({
  row,
  onChange,
}: {
  row: FilterRow;
  onChange: (values: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useCloseOnOutsideClick(open, () => setOpen(false));
  const def = fieldDef(row.field);

  const label =
    row.values.length === 0
      ? "Chọn giá trị…"
      : row.values
          .map((v) => def.options?.find((o) => o.value === v)?.label ?? v)
          .join(", ");

  return (
    <div className={styles.multi} ref={ref}>
      <button
        type="button"
        className={styles.multiTrigger}
        aria-expanded={open}
        aria-label={`Giá trị cho ${def.label}`}
        onClick={() => setOpen((v) => !v)}
      >
        <span
          className={`${styles.multiValue} ${
            row.values.length === 0 ? styles.multiPlaceholder : ""
          }`}
        >
          {label}
        </span>
        <span aria-hidden="true">▾</span>
      </button>

      {open && (
        <div className={styles.popover} role="listbox" aria-multiselectable="true">
          {def.options!.map((o) => {
            const selected = row.values.includes(o.value);
            return (
              <button
                key={o.value}
                type="button"
                role="option"
                aria-selected={selected}
                className={`${styles.option} ${selected ? styles.optionOn : ""}`}
                onClick={() =>
                  onChange(
                    selected
                      ? row.values.filter((v) => v !== o.value)
                      : [...row.values, o.value],
                  )
                }
              >
                <Check
                  size={14}
                  aria-hidden="true"
                  style={{ opacity: selected ? 1 : 0.15 }}
                />
                {o.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export interface FilterBuilderProps {
  rows: FilterRow[];
  mode: MatchMode;
  onRowsChange: (rows: FilterRow[]) => void;
  onModeChange: (mode: MatchMode) => void;
  onReset: () => void;
  /** Số đơn còn lại sau khi lọc, hiện ở chân bảng. */
  result: number;
}

export function OrderFilterBuilder({
  rows,
  mode,
  onRowsChange,
  onModeChange,
  onReset,
  result,
}: FilterBuilderProps) {
  const [addOpen, setAddOpen] = useState(false);
  const addRef = useCloseOnOutsideClick(addOpen, () => setAddOpen(false));

  const usedFields = new Set(rows.map((r) => r.field));
  const remaining = FIELDS.filter((f) => !usedFields.has(f.key));

  function edit(id: string, patch: Partial<FilterRow>) {
    onRowsChange(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  return (
    <div className={styles.panel}>
      <div className={styles.head}>
        <label htmlFor="match-mode">Khớp</label>
        <select
          id="match-mode"
          className={styles.control}
          style={{ width: "auto" }}
          value={mode}
          onChange={(e) => onModeChange(e.target.value as MatchMode)}
        >
          <option value="ALL">Tất cả</option>
          <option value="ANY">Bất kỳ</option>
        </select>
        <span>các điều kiện sau:</span>
      </div>

      {rows.length === 0 ? (
        <p className={styles.empty}>
          Chưa có điều kiện nào. Bấm <strong>Thêm điều kiện</strong> để bắt đầu
          lọc.
        </p>
      ) : (
        <div className={styles.rows}>
          {rows.map((row) => {
            const def = fieldDef(row.field);
            const Icon = def.icon;
            return (
              <div className={styles.row} key={row.id}>
                <span className={styles.field}>
                  <Icon size={15} aria-hidden="true" />
                  <span className={styles.fieldName}>{def.label}</span>
                </span>

                <select
                  className={styles.control}
                  aria-label={`Phép so cho ${def.label}`}
                  value={row.op}
                  disabled={def.ops.length === 1}
                  onChange={(e) => edit(row.id, { op: e.target.value })}
                >
                  {def.ops.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>

                {def.kind === "multi" && (
                  <MultiSelect
                    row={row}
                    onChange={(values) => edit(row.id, { values })}
                  />
                )}

                {def.kind === "range" && (
                  <div className={styles.range}>
                    <input
                      className={styles.control}
                      type="number"
                      min={0}
                      inputMode="numeric"
                      placeholder="Từ"
                      aria-label={`${def.label} từ`}
                      value={row.from}
                      onChange={(e) => edit(row.id, { from: e.target.value })}
                    />
                    <span className={styles.rangeDash} aria-hidden="true">
                      –
                    </span>
                    <input
                      className={styles.control}
                      type="number"
                      min={0}
                      inputMode="numeric"
                      placeholder="Đến"
                      aria-label={`${def.label} đến`}
                      value={row.to}
                      onChange={(e) => edit(row.id, { to: e.target.value })}
                    />
                  </div>
                )}

                <button
                  type="button"
                  className={styles.remove}
                  aria-label={`Bỏ điều kiện ${def.label}`}
                  onClick={() => onRowsChange(rows.filter((r) => r.id !== row.id))}
                >
                  <Minus size={16} aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      <div className={styles.addWrap} ref={addRef}>
        <button
          type="button"
          className={styles.add}
          disabled={remaining.length === 0}
          aria-expanded={addOpen}
          title={
            remaining.length === 0 ? "Đã dùng hết các trường lọc" : undefined
          }
          onClick={() => setAddOpen((v) => !v)}
        >
          <Plus size={16} aria-hidden="true" /> Thêm điều kiện
        </button>

        {addOpen && remaining.length > 0 && (
          <div className={styles.addMenu} role="menu">
            {remaining.map((f) => {
              const Icon = f.icon;
              return (
                <button
                  key={f.key}
                  type="button"
                  role="menuitem"
                  className={styles.option}
                  onClick={() => {
                    onRowsChange([...rows, newRow(f.key)]);
                    setAddOpen(false);
                  }}
                >
                  <Icon size={15} aria-hidden="true" />
                  {f.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className={styles.foot}>
        <span className={styles.footNote}>
          {countConditions(rows)} điều kiện đang áp dụng · {result} đơn khớp
        </span>
        <button
          type="button"
          className={styles.ghost}
          onClick={onReset}
          disabled={rows.length === 0}
        >
          <RotateCcw size={15} aria-hidden="true" /> Đặt lại
        </button>
      </div>
    </div>
  );
}

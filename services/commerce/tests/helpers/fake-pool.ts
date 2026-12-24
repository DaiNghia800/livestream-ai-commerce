import type { Pool, PoolClient } from "pg";
import { vi } from "vitest";

export interface FakeResult {
  rows?: unknown[];
  /** pg khai kiểu `number | null`, nên test được phép trả null. */
  rowCount?: number | null;
}

type Reply = FakeResult | Error | ((params: unknown[]) => FakeResult);

/**
 * Pool giả trả lời theo mẫu câu SQL, cho những nhánh mà database thật
 * không dựng được đúng lúc: mất kết nối giữa chừng, thua cuộc đua...
 *
 * Luật khớp theo thứ tự, luật đầu tiên trúng thì dùng. Không trúng luật
 * nào thì trả về rỗng.
 */
export function fakePool(rules: Array<[RegExp, Reply]> = []) {
  const statements: string[] = [];
  const release = vi.fn();
  const query = vi.fn(async (sql: string, params: unknown[] = []) => {
    statements.push(sql);
    const reply = rules.find(([pattern]) => pattern.test(sql))?.[1];
    if (reply instanceof Error) throw reply;
    const result = typeof reply === "function" ? reply(params) : (reply ?? {});
    const rows = result.rows ?? [];
    return { rows, rowCount: result.rowCount === undefined ? rows.length : result.rowCount };
  });
  const client = { query, release } as unknown as PoolClient;
  const connect = vi.fn(async () => client);
  const pool = { connect, query } as unknown as Pool;
  return { pool, client, query, release, connect, statements };
}

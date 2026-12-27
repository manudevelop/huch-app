export type SqlParam = string | number | null | Uint8Array;

export interface SqlTransaction {
  exec(sql: string, params?: readonly SqlParam[]): Promise<void>;
  query<T extends Record<string, unknown>>(
    sql: string,
    params?: readonly SqlParam[],
  ): Promise<T[]>;
}

export interface SqlExecutor extends SqlTransaction {
  readonly isPersistent: boolean;
  transaction<T>(fn: (tx: SqlTransaction) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

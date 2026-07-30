import initSqlJs, { type Database, type SqlJsStatic } from "sql.js";
import type { SqliteDriver } from "./index";

export class SqlJsDriver implements SqliteDriver {
  private constructor(
    private SQL: SqlJsStatic,
    private database: Database,
  ) {}

  static async create(bytes?: Uint8Array): Promise<SqlJsDriver> {
    const SQL = await initSqlJs();
    return new SqlJsDriver(
      SQL,
      bytes ? new SQL.Database(bytes) : new SQL.Database(),
    );
  }

  async execute(sql: string, params: unknown[] = []): Promise<void> {
    this.database.run(sql, params as never[]);
  }

  async select<T extends Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> {
    const statement = this.database.prepare(sql);
    try {
      statement.bind(params as never[]);
      const rows: T[] = [];
      while (statement.step()) rows.push(statement.getAsObject() as T);
      return rows;
    } finally {
      statement.free();
    }
  }

  async export(): Promise<Uint8Array> {
    return this.database.export();
  }
  async replace(bytes: Uint8Array): Promise<void> {
    this.database.close();
    this.database = new this.SQL.Database(bytes);
  }
}

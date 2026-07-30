import type { WorkEntry } from "@weekly/domain";
import type { WorkEntryRepository } from "@weekly/repository-contracts";

export interface SqliteDriver {
  execute(sql: string, params?: unknown[]): Promise<void>;
  select<T extends Record<string, unknown>>(
    sql: string,
    params?: unknown[],
  ): Promise<T[]>;
  export?(): Promise<Uint8Array>;
  replace?(bytes: Uint8Array): Promise<void>;
}

export const schemaMigrations = [
  {
    version: 1,
    statements: [
      `CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS work_entries (
        id TEXT PRIMARY KEY,
        local_owner_id TEXT NOT NULL,
        user_id TEXT,
        created_by_device_id TEXT NOT NULL,
        last_modified_device_id TEXT NOT NULL,
        entity_version INTEGER NOT NULL,
        server_version INTEGER,
        sync_status TEXT NOT NULL,
        last_synced_at TEXT,
        content TEXT NOT NULL CHECK(length(content) BETWEEN 1 AND 2000),
        category TEXT NOT NULL,
        record_date TEXT NOT NULL,
        week_id TEXT NOT NULL,
        project_tag_ids TEXT NOT NULL,
        include_in_report INTEGER NOT NULL,
        source_type TEXT NOT NULL,
        source_ref TEXT,
        sort_order INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      )`,
      `CREATE INDEX IF NOT EXISTS idx_work_entries_week ON work_entries(week_id, deleted_at, sort_order)`,
    ],
  },
] as const;

export async function migrate(driver: SqliteDriver): Promise<void> {
  await driver.execute(
    "CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)",
  );
  const applied = await driver.select<{ version: number }>(
    "SELECT version FROM schema_migrations",
  );
  const versions = new Set(applied.map((row) => row.version));
  for (const migration of schemaMigrations) {
    if (versions.has(migration.version)) continue;
    await driver.execute("BEGIN");
    try {
      for (const statement of migration.statements)
        await driver.execute(statement);
      await driver.execute(
        "INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)",
        [migration.version, new Date().toISOString()],
      );
      await driver.execute("COMMIT");
    } catch (error) {
      await driver.execute("ROLLBACK");
      throw new Error(`SQLite Schema V${migration.version}迁移失败`, {
        cause: error,
      });
    }
  }
}

export async function getSchemaVersion(driver: SqliteDriver): Promise<number> {
  const [row] = await driver.select<{ version: number | null }>(
    "SELECT MAX(version) AS version FROM schema_migrations",
  );
  return row?.version ?? 0;
}

export class SqliteWorkEntryRepository implements WorkEntryRepository {
  constructor(private readonly driver: SqliteDriver) {}

  async save(entry: WorkEntry): Promise<void> {
    await this.driver.execute(
      `INSERT INTO work_entries VALUES (${Array.from({ length: 21 }, () => "?").join(",")})
       ON CONFLICT(id) DO UPDATE SET
       local_owner_id=excluded.local_owner_id,user_id=excluded.user_id,created_by_device_id=excluded.created_by_device_id,
       last_modified_device_id=excluded.last_modified_device_id,entity_version=excluded.entity_version,server_version=excluded.server_version,
       sync_status=excluded.sync_status,last_synced_at=excluded.last_synced_at,content=excluded.content,category=excluded.category,
       record_date=excluded.record_date,week_id=excluded.week_id,project_tag_ids=excluded.project_tag_ids,
       include_in_report=excluded.include_in_report,source_type=excluded.source_type,source_ref=excluded.source_ref,
       sort_order=excluded.sort_order,updated_at=excluded.updated_at,deleted_at=excluded.deleted_at`,
      toRow(entry),
    );
  }

  async findById(id: string): Promise<WorkEntry | null> {
    const [row] = await this.driver.select<DbRow>(
      "SELECT * FROM work_entries WHERE id = ?",
      [id],
    );
    return row ? fromRow(row) : null;
  }

  async listAll(): Promise<WorkEntry[]> {
    const rows = await this.driver.select<DbRow>(
      "SELECT * FROM work_entries WHERE deleted_at IS NULL ORDER BY sort_order, created_at",
    );
    return rows.map(fromRow);
  }

  async listByWeek(weekId: string): Promise<WorkEntry[]> {
    const rows = await this.driver.select<DbRow>(
      "SELECT * FROM work_entries WHERE week_id = ? AND deleted_at IS NULL ORDER BY sort_order, created_at",
      [weekId],
    );
    return rows.map(fromRow);
  }

  async softDelete(
    id: string,
    deletedAt: string,
    deviceId: string,
  ): Promise<void> {
    await this.driver.execute(
      "UPDATE work_entries SET deleted_at=?, updated_at=?, last_modified_device_id=?, entity_version=entity_version+1 WHERE id=? AND deleted_at IS NULL",
      [deletedAt, deletedAt, deviceId, id],
    );
  }

  async restore(
    id: string,
    restoredAt: string,
    deviceId: string,
  ): Promise<void> {
    await this.driver.execute(
      "UPDATE work_entries SET deleted_at=NULL, updated_at=?, last_modified_device_id=?, entity_version=entity_version+1 WHERE id=? AND deleted_at IS NOT NULL",
      [restoredAt, deviceId, id],
    );
  }
}

export async function backupDatabase(
  driver: SqliteDriver,
): Promise<Uint8Array> {
  if (!driver.export) throw new Error("当前SQLite驱动不支持内存备份导出");
  return driver.export();
}

export async function restoreDatabase(
  driver: SqliteDriver,
  bytes: Uint8Array,
): Promise<void> {
  if (!bytes.length) throw new Error("备份文件为空");
  if (!driver.replace) throw new Error("当前SQLite驱动不支持替换恢复");
  await driver.replace(bytes);
  await migrate(driver);
}

export async function createTauriSqliteDriver(
  databaseUrl = "sqlite:weekly.db",
): Promise<SqliteDriver> {
  const { default: Database } = await import("@tauri-apps/plugin-sql");
  const database = await Database.load(databaseUrl);
  return {
    async execute(sql, params = []) {
      await database.execute(sql, params);
    },
    async select<T extends Record<string, unknown>>(
      sql: string,
      params: unknown[] = [],
    ) {
      return database.select<T[]>(sql, params);
    },
  };
}

interface DbRow extends Record<string, unknown> {
  id: string;
  local_owner_id: string;
  user_id: string | null;
  created_by_device_id: string;
  last_modified_device_id: string;
  entity_version: number;
  server_version: number | null;
  sync_status: WorkEntry["syncStatus"];
  last_synced_at: string | null;
  content: string;
  category: WorkEntry["category"];
  record_date: string;
  week_id: string;
  project_tag_ids: string;
  include_in_report: number;
  source_type: "manual";
  source_ref: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

function toRow(entry: WorkEntry): unknown[] {
  return [
    entry.id,
    entry.localOwnerId,
    entry.userId,
    entry.createdByDeviceId,
    entry.lastModifiedDeviceId,
    entry.entityVersion,
    entry.serverVersion,
    entry.syncStatus,
    entry.lastSyncedAt,
    entry.content,
    entry.category,
    entry.recordDate,
    entry.weekId,
    JSON.stringify(entry.projectTagIds),
    entry.includeInReport ? 1 : 0,
    entry.sourceType,
    entry.sourceRef,
    entry.sortOrder,
    entry.createdAt,
    entry.updatedAt,
    entry.deletedAt,
  ];
}

function fromRow(row: DbRow): WorkEntry {
  return {
    id: row.id,
    localOwnerId: row.local_owner_id,
    userId: row.user_id,
    createdByDeviceId: row.created_by_device_id,
    lastModifiedDeviceId: row.last_modified_device_id,
    entityVersion: row.entity_version,
    serverVersion: row.server_version,
    syncStatus: row.sync_status,
    lastSyncedAt: row.last_synced_at,
    content: row.content,
    category: row.category,
    recordDate: row.record_date,
    weekId: row.week_id,
    projectTagIds: JSON.parse(row.project_tag_ids) as string[],
    includeInReport: Boolean(row.include_in_report),
    sourceType: row.source_type,
    sourceRef: row.source_ref,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

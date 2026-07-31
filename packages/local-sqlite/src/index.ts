import type {
  ReportSection,
  WeeklyReport,
  WeeklyReportAggregate,
  WeeklyReportRevision,
  WeeklyReportSource,
  WorkEntry,
} from "@weekly/domain";
import type {
  WeeklyReportRepository,
  WorkEntryRepository,
} from "@weekly/repository-contracts";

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
  {
    version: 2,
    statements: [
      `UPDATE work_entries SET category='completed' WHERE category IS NULL OR category NOT IN ('completed','in_progress','risk','next_plan')`,
      `UPDATE work_entries SET include_in_report=1 WHERE include_in_report IS NULL`,
      `CREATE TABLE IF NOT EXISTS weekly_reports (
        id TEXT PRIMARY KEY, week_id TEXT NOT NULL UNIQUE, week_start TEXT NOT NULL, week_end TEXT NOT NULL,
        title TEXT NOT NULL, status TEXT NOT NULL, generated_at TEXT NOT NULL, created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL, version INTEGER NOT NULL, deleted_at TEXT, created_by TEXT, device_id TEXT
      )`,
      `CREATE TABLE IF NOT EXISTS report_sections (
        id TEXT PRIMARY KEY, report_id TEXT NOT NULL, section_type TEXT NOT NULL, title TEXT NOT NULL,
        content TEXT NOT NULL, sort_order INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
        version INTEGER NOT NULL, deleted_at TEXT, FOREIGN KEY(report_id) REFERENCES weekly_reports(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS weekly_report_sources (
        report_id TEXT NOT NULL, work_entry_id TEXT NOT NULL, source_entity_version INTEGER NOT NULL,
        included_at TEXT NOT NULL, PRIMARY KEY(report_id, work_entry_id),
        FOREIGN KEY(report_id) REFERENCES weekly_reports(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS weekly_report_revisions (
        id TEXT PRIMARY KEY, report_id TEXT NOT NULL, snapshot TEXT NOT NULL, reason TEXT NOT NULL,
        created_at TEXT NOT NULL, FOREIGN KEY(report_id) REFERENCES weekly_reports(id) ON DELETE CASCADE
      )`,
      `CREATE INDEX IF NOT EXISTS idx_report_sections_order ON report_sections(report_id, deleted_at, sort_order)`,
      `CREATE INDEX IF NOT EXISTS idx_report_revisions_report ON weekly_report_revisions(report_id, created_at)`,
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

export class SqliteWeeklyReportRepository implements WeeklyReportRepository {
  constructor(private readonly driver: SqliteDriver) {}

  async findByWeek(weekId: string): Promise<WeeklyReportAggregate | null> {
    const [report] = await this.driver.select<ReportRow>(
      "SELECT * FROM weekly_reports WHERE week_id=? AND deleted_at IS NULL",
      [weekId],
    );
    if (!report) return null;
    const sections = await this.driver.select<SectionRow>(
      "SELECT * FROM report_sections WHERE report_id=? AND deleted_at IS NULL ORDER BY sort_order, created_at",
      [report.id],
    );
    const sources = await this.driver.select<SourceRow>(
      "SELECT * FROM weekly_report_sources WHERE report_id=? ORDER BY included_at, work_entry_id",
      [report.id],
    );
    return {
      report: reportFromRow(report),
      sections: sections.map(sectionFromRow),
      sources: sources.map(sourceFromRow),
    };
  }

  async save(
    aggregate: WeeklyReportAggregate,
    expectedVersion?: number,
  ): Promise<void> {
    await this.driver.execute("BEGIN");
    try {
      await this.assertVersion(aggregate.report.id, expectedVersion);
      await this.saveAggregate(aggregate);
      await this.driver.execute("COMMIT");
    } catch (error) {
      await this.driver.execute("ROLLBACK");
      throw error;
    }
  }

  async regenerate(
    aggregate: WeeklyReportAggregate,
    revision: WeeklyReportRevision,
    expectedVersion: number,
  ): Promise<void> {
    await this.driver.execute("BEGIN");
    try {
      await this.assertVersion(aggregate.report.id, expectedVersion);
      await this.driver.execute(
        "INSERT INTO weekly_report_revisions(id,report_id,snapshot,reason,created_at) VALUES (?,?,?,?,?)",
        [
          revision.id,
          revision.reportId,
          revision.snapshot,
          revision.reason,
          revision.createdAt,
        ],
      );
      await this.saveAggregate(aggregate);
      await this.driver.execute("COMMIT");
    } catch (error) {
      await this.driver.execute("ROLLBACK");
      throw error;
    }
  }

  async listRevisions(reportId: string): Promise<WeeklyReportRevision[]> {
    const rows = await this.driver.select<RevisionRow>(
      "SELECT * FROM weekly_report_revisions WHERE report_id=? ORDER BY created_at",
      [reportId],
    );
    return rows.map((row) => ({
      id: row.id,
      reportId: row.report_id,
      snapshot: row.snapshot,
      reason: "before_regenerate",
      createdAt: row.created_at,
    }));
  }

  async softDelete(id: string, deletedAt: string): Promise<void> {
    await this.driver.execute(
      "UPDATE weekly_reports SET deleted_at=?,updated_at=?,version=version+1 WHERE id=? AND deleted_at IS NULL",
      [deletedAt, deletedAt, id],
    );
  }

  private async assertVersion(id: string, expected?: number): Promise<void> {
    if (expected === undefined) return;
    const [row] = await this.driver.select<{ version: number }>(
      "SELECT version FROM weekly_reports WHERE id=?",
      [id],
    );
    if (row?.version !== expected) {
      throw new Error("周报已被更新，请重新加载后再试");
    }
  }

  private async saveAggregate(aggregate: WeeklyReportAggregate): Promise<void> {
    const report = aggregate.report;
    await this.driver.execute(
      `INSERT INTO weekly_reports VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(id) DO UPDATE SET week_id=excluded.week_id,week_start=excluded.week_start,week_end=excluded.week_end,
       title=excluded.title,status=excluded.status,generated_at=excluded.generated_at,updated_at=excluded.updated_at,
       version=excluded.version,deleted_at=excluded.deleted_at,created_by=excluded.created_by,device_id=excluded.device_id`,
      [
        report.id,
        report.weekId,
        report.weekStart,
        report.weekEnd,
        report.title,
        report.status,
        report.generatedAt,
        report.createdAt,
        report.updatedAt,
        report.version,
        report.deletedAt,
        report.createdBy,
        report.deviceId,
      ],
    );
    await this.driver.execute("DELETE FROM report_sections WHERE report_id=?", [
      report.id,
    ]);
    await this.driver.execute(
      "DELETE FROM weekly_report_sources WHERE report_id=?",
      [report.id],
    );
    for (const section of aggregate.sections) {
      await this.driver.execute(
        "INSERT INTO report_sections VALUES (?,?,?,?,?,?,?,?,?,?)",
        [
          section.id,
          section.reportId,
          section.sectionType,
          section.title,
          section.content,
          section.sortOrder,
          section.createdAt,
          section.updatedAt,
          section.version,
          section.deletedAt,
        ],
      );
    }
    for (const source of aggregate.sources) {
      await this.driver.execute(
        "INSERT INTO weekly_report_sources VALUES (?,?,?,?)",
        [
          source.reportId,
          source.workEntryId,
          source.sourceEntityVersion,
          source.includedAt,
        ],
      );
    }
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
  category: WorkEntry["category"] | null;
  record_date: string;
  week_id: string;
  project_tag_ids: string;
  include_in_report: number | null;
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
    category: row.category ?? "completed",
    recordDate: row.record_date,
    weekId: row.week_id,
    projectTagIds: JSON.parse(row.project_tag_ids) as string[],
    includeInReport:
      row.include_in_report === null ? true : Boolean(row.include_in_report),
    sourceType: row.source_type,
    sourceRef: row.source_ref,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

interface ReportRow extends Record<string, unknown> {
  id: string;
  week_id: string;
  week_start: string;
  week_end: string;
  title: string;
  status: WeeklyReport["status"];
  generated_at: string;
  created_at: string;
  updated_at: string;
  version: number;
  deleted_at: string | null;
  created_by: string | null;
  device_id: string | null;
}
interface SectionRow extends Record<string, unknown> {
  id: string;
  report_id: string;
  section_type: ReportSection["sectionType"];
  title: string;
  content: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
  version: number;
  deleted_at: string | null;
}
interface SourceRow extends Record<string, unknown> {
  report_id: string;
  work_entry_id: string;
  source_entity_version: number;
  included_at: string;
}
interface RevisionRow extends Record<string, unknown> {
  id: string;
  report_id: string;
  snapshot: string;
  reason: string;
  created_at: string;
}
function reportFromRow(row: ReportRow): WeeklyReport {
  return {
    id: row.id,
    weekId: row.week_id,
    weekStart: row.week_start,
    weekEnd: row.week_end,
    title: row.title,
    status: row.status,
    generatedAt: row.generated_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    version: row.version,
    deletedAt: row.deleted_at,
    createdBy: row.created_by,
    deviceId: row.device_id,
  };
}
function sectionFromRow(row: SectionRow): ReportSection {
  return {
    id: row.id,
    reportId: row.report_id,
    sectionType: row.section_type,
    title: row.title,
    content: row.content,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    version: row.version,
    deletedAt: row.deleted_at,
  };
}
function sourceFromRow(row: SourceRow): WeeklyReportSource {
  return {
    reportId: row.report_id,
    workEntryId: row.work_entry_id,
    sourceEntityVersion: row.source_entity_version,
    includedAt: row.included_at,
  };
}

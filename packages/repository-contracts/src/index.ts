import type {
  WeeklyReportAggregate,
  WeeklyReportRevision,
  WorkEntry,
} from "@weekly/domain";

export interface WorkEntryRepository {
  save(entry: WorkEntry): Promise<void>;
  findById(id: string): Promise<WorkEntry | null>;
  listAll(): Promise<WorkEntry[]>;
  listByWeek(weekId: string): Promise<WorkEntry[]>;
  softDelete(id: string, deletedAt: string, deviceId: string): Promise<void>;
  restore(id: string, restoredAt: string, deviceId: string): Promise<void>;
}

export interface WeeklyReportRepository {
  findByWeek(weekId: string): Promise<WeeklyReportAggregate | null>;
  save(
    aggregate: WeeklyReportAggregate,
    expectedVersion?: number,
  ): Promise<void>;
  regenerate(
    aggregate: WeeklyReportAggregate,
    revision: WeeklyReportRevision,
    expectedVersion: number,
  ): Promise<void>;
  listRevisions(reportId: string): Promise<WeeklyReportRevision[]>;
  softDelete(id: string, deletedAt: string): Promise<void>;
}

export class MemoryWorkEntryRepository implements WorkEntryRepository {
  private readonly entries = new Map<string, WorkEntry>();
  async save(entry: WorkEntry): Promise<void> {
    this.entries.set(entry.id, structuredClone(entry));
  }
  async findById(id: string): Promise<WorkEntry | null> {
    return structuredClone(this.entries.get(id) ?? null);
  }
  async listAll(): Promise<WorkEntry[]> {
    return [...this.entries.values()]
      .filter((entry) => !entry.deletedAt)
      .sort(compareEntries)
      .map((entry) => structuredClone(entry));
  }
  async listByWeek(weekId: string): Promise<WorkEntry[]> {
    return [...this.entries.values()]
      .filter((e) => e.weekId === weekId && !e.deletedAt)
      .sort(compareEntries)
      .map((e) => structuredClone(e));
  }
  async softDelete(
    id: string,
    deletedAt: string,
    deviceId: string,
  ): Promise<void> {
    const entry = this.entries.get(id);
    if (!entry || entry.deletedAt) return;
    this.entries.set(id, {
      ...entry,
      deletedAt,
      updatedAt: deletedAt,
      lastModifiedDeviceId: deviceId,
      entityVersion: entry.entityVersion + 1,
    });
  }
  async restore(
    id: string,
    restoredAt: string,
    deviceId: string,
  ): Promise<void> {
    const entry = this.entries.get(id);
    if (!entry?.deletedAt) return;
    this.entries.set(id, {
      ...entry,
      deletedAt: null,
      updatedAt: restoredAt,
      lastModifiedDeviceId: deviceId,
      entityVersion: entry.entityVersion + 1,
    });
  }
}

export class MemoryWeeklyReportRepository implements WeeklyReportRepository {
  private readonly reports = new Map<string, WeeklyReportAggregate>();
  private readonly revisions = new Map<string, WeeklyReportRevision[]>();

  async findByWeek(weekId: string): Promise<WeeklyReportAggregate | null> {
    const aggregate = [...this.reports.values()].find(
      (item) => item.report.weekId === weekId && !item.report.deletedAt,
    );
    return aggregate ? structuredClone(aggregate) : null;
  }

  async save(
    aggregate: WeeklyReportAggregate,
    expectedVersion?: number,
  ): Promise<void> {
    const current = this.reports.get(aggregate.report.id);
    if (
      expectedVersion !== undefined &&
      current?.report.version !== expectedVersion
    ) {
      throw new Error("周报已被更新，请重新加载后再试");
    }
    this.reports.set(aggregate.report.id, structuredClone(aggregate));
  }

  async regenerate(
    aggregate: WeeklyReportAggregate,
    revision: WeeklyReportRevision,
    expectedVersion: number,
  ): Promise<void> {
    await this.save(aggregate, expectedVersion);
    this.revisions.set(revision.reportId, [
      ...(this.revisions.get(revision.reportId) ?? []),
      structuredClone(revision),
    ]);
  }

  async listRevisions(reportId: string): Promise<WeeklyReportRevision[]> {
    return structuredClone(this.revisions.get(reportId) ?? []);
  }

  async softDelete(id: string, deletedAt: string): Promise<void> {
    const aggregate = this.reports.get(id);
    if (!aggregate || aggregate.report.deletedAt) return;
    this.reports.set(id, {
      ...structuredClone(aggregate),
      report: {
        ...aggregate.report,
        deletedAt,
        updatedAt: deletedAt,
        version: aggregate.report.version + 1,
      },
    });
  }
}

function compareEntries(left: WorkEntry, right: WorkEntry): number {
  return (
    left.sortOrder - right.sortOrder ||
    left.createdAt.localeCompare(right.createdAt)
  );
}

import {
  createRegenerationRevision,
  generateWeeklyReport,
  incrementWeeklyReport,
  type WeekInfo,
  type WeeklyReportAggregate,
} from "@weekly/domain";
import type {
  WeeklyReportRepository,
  WorkEntryRepository,
} from "@weekly/repository-contracts";

export class WeeklyReportApplication {
  constructor(
    private readonly workEntries: WorkEntryRepository,
    private readonly reports: WeeklyReportRepository,
  ) {}

  load(weekId: string): Promise<WeeklyReportAggregate | null> {
    return this.reports.findByWeek(weekId);
  }

  async generate(
    week: WeekInfo,
    deviceId?: string,
  ): Promise<WeeklyReportAggregate> {
    if (await this.reports.findByWeek(week.id))
      throw new Error("本周周报已经存在");
    const entries = await this.workEntries.listByWeek(week.id);
    const aggregate = generateWeeklyReport(
      entries,
      week,
      deviceId ? { deviceId } : {},
    );
    await this.reports.save(aggregate);
    return aggregate;
  }

  async increment(
    week: WeekInfo,
  ): Promise<{ aggregate: WeeklyReportAggregate; changed: boolean }> {
    const current = await this.requireReport(week.id);
    const entries = await this.workEntries.listByWeek(week.id);
    const updated = incrementWeeklyReport(current, entries, week);
    if (updated === current) return { aggregate: current, changed: false };
    await this.reports.save(updated, current.report.version);
    return { aggregate: updated, changed: true };
  }

  async regenerate(
    week: WeekInfo,
    deviceId?: string,
  ): Promise<WeeklyReportAggregate> {
    const current = await this.requireReport(week.id);
    const entries = await this.workEntries.listByWeek(week.id);
    const generated = generateWeeklyReport(entries, week, {
      id: current.report.id,
      deviceId: deviceId ?? current.report.deviceId,
    });
    const updated: WeeklyReportAggregate = {
      ...generated,
      report: {
        ...generated.report,
        createdAt: current.report.createdAt,
        version: current.report.version + 1,
      },
    };
    const revision = createRegenerationRevision(current);
    await this.reports.regenerate(updated, revision, current.report.version);
    return updated;
  }

  async saveDraft(
    draft: WeeklyReportAggregate,
    expectedVersion: number,
  ): Promise<WeeklyReportAggregate> {
    const now = new Date().toISOString();
    const saved: WeeklyReportAggregate = {
      ...draft,
      report: {
        ...draft.report,
        updatedAt: now,
        version: expectedVersion + 1,
      },
      sections: draft.sections.map((section) => ({
        ...section,
        updatedAt: now,
        version: section.version + 1,
      })),
    };
    await this.reports.save(saved, expectedVersion);
    return saved;
  }

  private async requireReport(weekId: string): Promise<WeeklyReportAggregate> {
    const report = await this.reports.findByWeek(weekId);
    if (!report) throw new Error("本周周报尚未生成");
    return report;
  }
}

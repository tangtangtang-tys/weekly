import type { WeekInfo, WorkEntry, WorkEntryCategory } from "./index";

export type WeeklyReportStatus = "draft" | "completed";
export type ReportSectionType = WorkEntryCategory;

export interface WeeklyReport {
  id: string;
  weekId: string;
  weekStart: string;
  weekEnd: string;
  title: string;
  status: WeeklyReportStatus;
  generatedAt: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  deletedAt: string | null;
  createdBy: string | null;
  deviceId: string | null;
}

export interface ReportSection {
  id: string;
  reportId: string;
  sectionType: ReportSectionType;
  title: string;
  content: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  version: number;
  deletedAt: string | null;
}

export interface WeeklyReportSource {
  reportId: string;
  workEntryId: string;
  sourceEntityVersion: number;
  includedAt: string;
}

export interface WeeklyReportRevision {
  id: string;
  reportId: string;
  snapshot: string;
  reason: "before_regenerate";
  createdAt: string;
}

export interface WeeklyReportAggregate {
  report: WeeklyReport;
  sections: ReportSection[];
  sources: WeeklyReportSource[];
}

export interface GenerateReportOptions {
  id?: string;
  now?: string;
  createdBy?: string | null;
  deviceId?: string | null;
}

export const reportSectionOrder = [
  "completed",
  "in_progress",
  "risk",
  "next_plan",
] as const satisfies readonly ReportSectionType[];

export const reportSectionTitles: Record<ReportSectionType, string> = {
  completed: "本周完成",
  in_progress: "进行中工作",
  risk: "问题与风险",
  next_plan: "下周计划",
};

export function selectReportEntries(
  entries: readonly WorkEntry[],
  weekId: string,
): WorkEntry[] {
  const weekEntries = entries.filter(
    (entry) => entry.weekId === weekId && !entry.deletedAt,
  );
  if (!weekEntries.length) {
    throw new Error("本周还没有工作记录，请先添加记录后再生成周报。");
  }
  const included = weekEntries.filter((entry) => entry.includeInReport);
  if (!included.length) {
    throw new Error("本周暂无需要纳入周报的记录，请先勾选相关工作记录。");
  }
  return included.sort(compareReportEntries);
}

export function generateWeeklyReport(
  entries: readonly WorkEntry[],
  week: WeekInfo,
  options: GenerateReportOptions = {},
): WeeklyReportAggregate {
  const selected = selectReportEntries(entries, week.id);
  const now = options.now ?? new Date().toISOString();
  const reportId = options.id ?? crypto.randomUUID();
  const report: WeeklyReport = {
    id: reportId,
    weekId: week.id,
    weekStart: week.startDate,
    weekEnd: week.endDate,
    title: `第 ${String(week.weekNumber).padStart(2, "0")} 周工作周报`,
    status: "draft",
    generatedAt: now,
    createdAt: now,
    updatedAt: now,
    version: 1,
    deletedAt: null,
    createdBy: options.createdBy ?? null,
    deviceId: options.deviceId ?? null,
  };
  const sections = reportSectionOrder.flatMap((sectionType, sortOrder) => {
    const sectionEntries = selected.filter(
      (entry) => entry.category === sectionType,
    );
    if (!sectionEntries.length) return [];
    return [
      {
        id: crypto.randomUUID(),
        reportId,
        sectionType,
        title: reportSectionTitles[sectionType],
        content: renderEntries(sectionEntries),
        sortOrder,
        createdAt: now,
        updatedAt: now,
        version: 1,
        deletedAt: null,
      } satisfies ReportSection,
    ];
  });
  return {
    report,
    sections,
    sources: selected.map((entry) => ({
      reportId,
      workEntryId: entry.id,
      sourceEntityVersion: entry.entityVersion,
      includedAt: now,
    })),
  };
}

export function incrementWeeklyReport(
  aggregate: WeeklyReportAggregate,
  entries: readonly WorkEntry[],
  week: WeekInfo,
  now = new Date().toISOString(),
): WeeklyReportAggregate {
  const selected = selectReportEntries(entries, week.id);
  const existingIds = new Set(
    aggregate.sources.map((source) => source.workEntryId),
  );
  const additions = selected.filter((entry) => !existingIds.has(entry.id));
  if (!additions.length) return aggregate;
  const sections = aggregate.sections.map((section) => ({ ...section }));
  for (const sectionType of reportSectionOrder) {
    const items = additions.filter((entry) => entry.category === sectionType);
    if (!items.length) continue;
    const addition = renderEntries(items);
    const existing = sections.find(
      (section) => section.sectionType === sectionType && !section.deletedAt,
    );
    if (existing) {
      existing.content = `${existing.content.trim()}\n${addition}`;
      existing.updatedAt = now;
      existing.version += 1;
    } else {
      sections.push({
        id: crypto.randomUUID(),
        reportId: aggregate.report.id,
        sectionType,
        title: reportSectionTitles[sectionType],
        content: addition,
        sortOrder: reportSectionOrder.indexOf(sectionType),
        createdAt: now,
        updatedAt: now,
        version: 1,
        deletedAt: null,
      });
    }
  }
  return {
    report: {
      ...aggregate.report,
      updatedAt: now,
      version: aggregate.report.version + 1,
    },
    sections: sections.sort((left, right) => left.sortOrder - right.sortOrder),
    sources: [
      ...aggregate.sources,
      ...additions.map((entry) => ({
        reportId: aggregate.report.id,
        workEntryId: entry.id,
        sourceEntityVersion: entry.entityVersion,
        includedAt: now,
      })),
    ],
  };
}

export function sourceEntriesChanged(
  sources: readonly WeeklyReportSource[],
  entries: readonly WorkEntry[],
  weekId: string,
): boolean {
  const current = entries.filter(
    (entry) =>
      entry.weekId === weekId && !entry.deletedAt && entry.includeInReport,
  );
  if (current.length !== sources.length) return true;
  const versions = new Map(
    sources.map((source) => [source.workEntryId, source.sourceEntityVersion]),
  );
  return current.some(
    (entry) => versions.get(entry.id) !== entry.entityVersion,
  );
}

export function createRegenerationRevision(
  aggregate: WeeklyReportAggregate,
  now = new Date().toISOString(),
): WeeklyReportRevision {
  return {
    id: crypto.randomUUID(),
    reportId: aggregate.report.id,
    snapshot: JSON.stringify(aggregate),
    reason: "before_regenerate",
    createdAt: now,
  };
}

function compareReportEntries(left: WorkEntry, right: WorkEntry): number {
  return (
    left.category.localeCompare(right.category) ||
    left.sortOrder - right.sortOrder ||
    right.recordDate.localeCompare(left.recordDate) ||
    left.createdAt.localeCompare(right.createdAt) ||
    left.id.localeCompare(right.id)
  );
}

function renderEntries(entries: readonly WorkEntry[]): string {
  const projectGroups = new Map<string, WorkEntry[]>();
  const untagged: WorkEntry[] = [];
  for (const entry of entries) {
    const project = entry.projectTagIds[0];
    if (!project) untagged.push(entry);
    else
      projectGroups.set(project, [
        ...(projectGroups.get(project) ?? []),
        entry,
      ]);
  }
  const lines: string[] = [];
  for (const [project, items] of projectGroups) {
    lines.push(`### ${project}`, ...items.map((item) => `- ${item.content}`));
  }
  lines.push(...untagged.map((item) => `- ${item.content}`));
  return lines.join("\n");
}

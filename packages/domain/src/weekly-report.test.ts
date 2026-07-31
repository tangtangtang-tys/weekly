import { describe, expect, it } from "vitest";
import {
  createRegenerationRevision,
  createWorkEntry,
  generateWeeklyReport,
  getWeekInfo,
  incrementWeeklyReport,
  selectReportEntries,
  sourceEntriesChanged,
} from "./index";

const week = getWeekInfo("2026-07-29", 1, "Asia/Shanghai");
function entry(
  id: string,
  category: "completed" | "in_progress" | "risk" | "next_plan",
  options: { included?: boolean; sortOrder?: number; date?: string } = {},
) {
  return createWorkEntry({
    id,
    content: `${id}工作内容`,
    category,
    recordDate: options.date ?? "2026-07-29",
    includeInReport: options.included ?? true,
    sortOrder: options.sortOrder ?? 0,
    localOwnerId: "owner",
    deviceId: "device",
    now: `2026-07-29T08:00:0${options.sortOrder ?? 0}.000Z`,
  });
}

describe("weekly report generation", () => {
  it("distinguishes no records from records excluded from reports", () => {
    expect(() => selectReportEntries([], week.id)).toThrow(
      "本周还没有工作记录",
    );
    expect(() =>
      selectReportEntries(
        [entry("excluded", "completed", { included: false })],
        week.id,
      ),
    ).toThrow("本周暂无需要纳入周报的记录");
  });

  it("groups included current-week entries, sorts them, and filters empty sections", () => {
    const report = generateWeeklyReport(
      [
        entry("later", "completed", { sortOrder: 1 }),
        entry("first", "completed", { sortOrder: 0 }),
        entry("risk", "risk"),
        entry("excluded", "next_plan", { included: false }),
        entry("other-week", "in_progress", { date: "2026-08-03" }),
      ],
      week,
      { id: "report-1", now: "2026-08-01T08:00:00.000Z" },
    );
    expect(report.sections.map((section) => section.sectionType)).toEqual([
      "completed",
      "risk",
    ]);
    expect(report.sections[0]?.content.indexOf("first")).toBeLessThan(
      report.sections[0]?.content.indexOf("later") ?? 0,
    );
    expect(report.sources.map((source) => source.workEntryId)).toEqual([
      "first",
      "later",
      "risk",
    ]);
  });

  it("increments only unsourced included entries without overwriting edited content", () => {
    const first = generateWeeklyReport([entry("one", "completed")], week, {
      id: "report-1",
    });
    first.sections[0]!.content = "用户编辑后的内容";
    const incremented = incrementWeeklyReport(
      first,
      [entry("one", "completed"), entry("two", "completed")],
      week,
      "2026-08-01T09:00:00.000Z",
    );
    expect(incremented.sections[0]?.content).toContain("用户编辑后的内容");
    expect(incremented.sections[0]?.content).toContain("two工作内容");
    expect(incremented.sources).toHaveLength(2);
    expect(
      incrementWeeklyReport(
        incremented,
        [entry("one", "completed"), entry("two", "completed")],
        week,
      ),
    ).toBe(incremented);
  });

  it("detects source changes and creates a regeneration snapshot", () => {
    const originalEntry = entry("one", "completed");
    const aggregate = generateWeeklyReport([originalEntry], week, {
      id: "report-1",
    });
    expect(
      sourceEntriesChanged(aggregate.sources, [originalEntry], week.id),
    ).toBe(false);
    expect(
      sourceEntriesChanged(
        aggregate.sources,
        [{ ...originalEntry, includeInReport: false }],
        week.id,
      ),
    ).toBe(true);
    const revision = createRegenerationRevision(
      aggregate,
      "2026-08-01T10:00:00.000Z",
    );
    expect(JSON.parse(revision.snapshot).report.id).toBe("report-1");
    expect(revision.reason).toBe("before_regenerate");
  });
});

import { describe, expect, it } from "vitest";
import { createWorkEntry, getWeekInfo } from "@weekly/domain";
import {
  MemoryWeeklyReportRepository,
  MemoryWorkEntryRepository,
} from "@weekly/repository-contracts";
import { WeeklyReportApplication } from "./index";

describe("WeeklyReportApplication", () => {
  it("generates, incrementally supplements, saves, and regenerates safely", async () => {
    const entries = new MemoryWorkEntryRepository();
    const reports = new MemoryWeeklyReportRepository();
    const application = new WeeklyReportApplication(entries, reports);
    const week = getWeekInfo("2026-07-29");
    const one = createWorkEntry({
      id: "one",
      content: "完成首项工作",
      recordDate: "2026-07-29",
      localOwnerId: "owner",
      deviceId: "device",
    });
    await entries.save(one);
    const generated = await application.generate(week, "device");
    expect(generated.sources).toHaveLength(1);

    await entries.save(
      createWorkEntry({
        id: "two",
        content: "发现新的风险",
        category: "risk",
        recordDate: "2026-07-30",
        localOwnerId: "owner",
        deviceId: "device",
      }),
    );
    const incremented = await application.increment(week);
    expect(incremented.changed).toBe(true);
    expect(incremented.aggregate.sources).toHaveLength(2);
    expect((await application.increment(week)).changed).toBe(false);

    const draft = structuredClone(incremented.aggregate);
    draft.report.title = "用户编辑标题";
    const saved = await application.saveDraft(
      draft,
      incremented.aggregate.report.version,
    );
    expect(saved.report.title).toBe("用户编辑标题");
    const regenerated = await application.regenerate(week);
    expect(regenerated.report.title).not.toBe("用户编辑标题");
    expect(await reports.listRevisions(regenerated.report.id)).toHaveLength(1);
  });
});

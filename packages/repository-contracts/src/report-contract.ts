import { expect } from "vitest";
import {
  createRegenerationRevision,
  createWorkEntry,
  generateWeeklyReport,
  getWeekInfo,
} from "@weekly/domain";
import type { WeeklyReportRepository } from "./index";

export async function verifyWeeklyReportRepository(
  factory: () => Promise<WeeklyReportRepository>,
): Promise<void> {
  const repository = await factory();
  const week = getWeekInfo("2026-07-29");
  const entry = createWorkEntry({
    id: "source-1",
    content: "周报Repository契约",
    category: "completed",
    recordDate: "2026-07-29",
    localOwnerId: "owner",
    deviceId: "device",
  });
  const aggregate = generateWeeklyReport([entry], week, { id: "report-1" });
  await repository.save(aggregate);
  expect(await repository.findByWeek(week.id)).toEqual(aggregate);

  const updated = {
    ...aggregate,
    report: { ...aggregate.report, title: "已更新标题", version: 2 },
    sections: aggregate.sections.map((section) => ({
      ...section,
      content: "已编辑栏目",
      version: 2,
    })),
  };
  await repository.save(updated, 1);
  expect((await repository.findByWeek(week.id))?.report.title).toBe(
    "已更新标题",
  );
  await expect(repository.save(updated, 1)).rejects.toThrow("周报已被更新");

  const regenerated = {
    ...updated,
    report: { ...updated.report, version: 3 },
  };
  const revision = createRegenerationRevision(updated);
  await repository.regenerate(regenerated, revision, 2);
  expect(await repository.listRevisions("report-1")).toEqual([revision]);
  await repository.softDelete("report-1", "2026-08-01T10:00:00.000Z");
  expect(await repository.findByWeek(week.id)).toBeNull();
}

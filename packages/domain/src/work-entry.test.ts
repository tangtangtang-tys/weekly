import { describe, expect, it } from "vitest";
import {
  createWorkEntry,
  getWeekId,
  getWeekInfo,
  normalizeRecordDate,
  shiftWeek,
  updateWorkEntry,
} from "./index";

describe("natural week", () => {
  it("calculates an ordinary Monday-based week and stable date range", () => {
    expect(getWeekInfo("2026-07-29", 1, "Asia/Shanghai")).toEqual({
      id: "week:2026-07-27:1",
      startDate: "2026-07-27",
      endDate: "2026-08-02",
      weekNumber: 31,
      weekYear: 2026,
      weekStartDay: 1,
    });
  });

  it("keeps month, year, and leap-year boundaries stable", () => {
    expect(getWeekId("2026-08-01")).toBe("week:2026-07-27:1");
    expect(getWeekInfo("2027-01-01")).toMatchObject({
      startDate: "2026-12-28",
      endDate: "2027-01-03",
      weekNumber: 53,
      weekYear: 2026,
    });
    expect(getWeekInfo("2024-02-29")).toMatchObject({
      startDate: "2024-02-26",
      endDate: "2024-03-03",
    });
  });

  it("supports Sunday and Monday week starts", () => {
    expect(getWeekId("2026-07-29", 1)).toBe("week:2026-07-27:1");
    expect(getWeekId("2026-07-29", 7)).toBe("week:2026-07-26:7");
  });

  it("converts instants using the selected time zone", () => {
    const instant = "2026-07-26T16:30:00.000Z";
    expect(normalizeRecordDate(instant, "Asia/Shanghai")).toBe("2026-07-27");
    expect(normalizeRecordDate(instant, "America/Los_Angeles")).toBe(
      "2026-07-26",
    );
    expect(getWeekId(instant, 1, "Asia/Shanghai")).toBe("week:2026-07-27:1");
    expect(getWeekId(instant, 1, "America/Los_Angeles")).toBe(
      "week:2026-07-20:1",
    );
  });

  it("shifts historical week ranges without using the current date", () => {
    const week = getWeekInfo("2026-12-30");
    expect(shiftWeek(week, -1)).toMatchObject({
      startDate: "2026-12-21",
      endDate: "2026-12-27",
    });
    expect(shiftWeek(week, 1)).toMatchObject({
      startDate: "2027-01-04",
      endDate: "2027-01-10",
    });
  });
});

describe("WorkEntry", () => {
  const base = createWorkEntry({
    id: "entry-1",
    localOwnerId: "owner-1",
    deviceId: "device-1",
    content: " 完成阶段1记录闭环 ",
    recordDate: "2026-07-29",
    now: "2026-07-29T08:00:00.000Z",
  });

  it("creates a complete sync-ready local entry", () => {
    expect(base).toMatchObject({
      id: "entry-1",
      localOwnerId: "owner-1",
      createdByDeviceId: "device-1",
      lastModifiedDeviceId: "device-1",
      content: "完成阶段1记录闭环",
      category: "in_progress",
      weekId: "week:2026-07-27:1",
      projectTagIds: [],
      includeInReport: true,
      sourceType: "manual",
      entityVersion: 1,
      serverVersion: null,
      syncStatus: "local_only",
      lastSyncedAt: null,
      deletedAt: null,
    });
  });

  it("increments the entity version only for effective changes", () => {
    const unchanged = updateWorkEntry(
      base,
      { content: ` ${base.content} ` },
      {
        deviceId: "device-2",
        now: "2026-07-29T09:00:00.000Z",
      },
    );
    expect(unchanged).toBe(base);

    const updated = updateWorkEntry(
      base,
      { content: "完成阶段1记录与筛选闭环", category: "completed" },
      { deviceId: "device-2", now: "2026-07-29T09:00:00.000Z" },
    );
    expect(updated).toMatchObject({
      entityVersion: 2,
      lastModifiedDeviceId: "device-2",
      updatedAt: "2026-07-29T09:00:00.000Z",
      syncStatus: "local_only",
    });
  });

  it("recalculates week ownership after changing the record date", () => {
    const moved = updateWorkEntry(
      base,
      { recordDate: "2026-08-03" },
      {
        deviceId: "device-2",
        weekStartDay: 1,
        timeZone: "Asia/Shanghai",
        now: "2026-07-29T09:00:00.000Z",
      },
    );
    expect(moved).toMatchObject({
      recordDate: "2026-08-03",
      weekId: "week:2026-08-03:1",
      entityVersion: 2,
    });
  });

  it("rejects invalid content, invalid tags, and invalid dates", () => {
    expect(() =>
      createWorkEntry({
        content: " ",
        recordDate: "2026-07-29",
        localOwnerId: "o",
        deviceId: "d",
      }),
    ).toThrow("1到2000");
    expect(() =>
      createWorkEntry({
        content: "有效内容",
        recordDate: "2026-07-29",
        localOwnerId: "o",
        deviceId: "d",
        projectTagIds: ["1", "2", "3", "4", "5", "6"],
      }),
    ).toThrow("最多5个");
    expect(() =>
      createWorkEntry({
        content: "有效内容",
        recordDate: "2026-02-30",
        localOwnerId: "o",
        deviceId: "d",
      }),
    ).toThrow("日期无效");
  });
});

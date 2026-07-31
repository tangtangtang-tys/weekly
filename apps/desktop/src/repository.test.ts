import { describe, expect, it, vi } from "vitest";
import { shallowRef } from "vue";
import { createWorkEntry } from "@weekly/domain";
import {
  MemoryWeeklyReportRepository,
  MemoryWorkEntryRepository,
} from "@weekly/repository-contracts";
import { createRepository, detectRepositoryMode } from "./repository";

describe("runtime repository selection", () => {
  it("selects memory in browser and SQLite in Tauri without user input", () => {
    expect(detectRepositoryMode({})).toBe("memory");
    expect(detectRepositoryMode({ __TAURI_INTERNALS__: {} })).toBe("sqlite");
  });

  it("uses only the runtime-selected factory", async () => {
    const memory = vi.fn(() => ({
      repository: new MemoryWorkEntryRepository(),
      reportRepository: new MemoryWeeklyReportRepository(),
    }));
    const sqlite = vi.fn(async () => ({
      repository: new MemoryWorkEntryRepository(),
      reportRepository: new MemoryWeeklyReportRepository(),
      schemaVersion: 2,
    }));

    expect((await createRepository("memory", { memory, sqlite })).mode).toBe(
      "memory",
    );
    expect(memory).toHaveBeenCalledOnce();
    expect(sqlite).not.toHaveBeenCalled();

    const sqliteContext = await createRepository("sqlite", { memory, sqlite });
    expect(sqliteContext.mode).toBe("sqlite");
    expect(sqliteContext.schemaVersion).toBe(2);
    expect(sqlite).toHaveBeenCalledOnce();
  });

  it("reports a clear error when the Tauri SQLite factory fails", async () => {
    const memory = vi.fn(() => ({
      repository: new MemoryWorkEntryRepository(),
      reportRepository: new MemoryWeeklyReportRepository(),
    }));
    const sqlite = vi
      .fn()
      .mockRejectedValue(new Error("plugin command failed"));
    await expect(
      createRepository("sqlite", { memory, sqlite }),
    ).rejects.toThrow("SQLite Repository初始化失败，请重新启动应用");
    expect(memory).not.toHaveBeenCalled();
  });

  it("stays clone-safe when the repository context is held by Vue", async () => {
    const context = shallowRef(await createRepository("memory"));
    const entry = createWorkEntry({
      id: "vue-context-entry",
      content: "验证Vue不会代理Repository实例",
      recordDate: "2026-07-30",
      localOwnerId: "owner",
      deviceId: "device",
    });
    await context.value.repository.save(entry);
    expect(await context.value.repository.listByWeek(entry.weekId)).toEqual([
      entry,
    ]);
  });
});

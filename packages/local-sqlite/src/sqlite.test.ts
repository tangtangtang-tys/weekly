import { describe, expect, it } from "vitest";
import { createWorkEntry, updateWorkEntry } from "@weekly/domain";
import { verifyWorkEntryRepository } from "@weekly/repository-contracts/contract";
import {
  backupDatabase,
  migrate,
  restoreDatabase,
  SqliteWorkEntryRepository,
} from "./index";
import { SqlJsDriver } from "./sqljs-driver";

describe("SqliteWorkEntryRepository contract", () => {
  it("passes the shared contract against SQLite", () =>
    verifyWorkEntryRepository(async () => {
      const driver = await SqlJsDriver.create();
      await migrate(driver);
      return new SqliteWorkEntryRepository(driver);
    }));

  it("migrates idempotently and restores a database backup", async () => {
    const source = await SqlJsDriver.create();
    await migrate(source);
    await migrate(source);
    const backup = await backupDatabase(source);
    const target = await SqlJsDriver.create();
    await restoreDatabase(target, backup);
    const versions = await target.select<{ version: number }>(
      "SELECT version FROM schema_migrations",
    );
    expect(versions).toEqual([{ version: 1 }]);
    const counts = await target.select<{ count: number }>(
      "SELECT COUNT(*) AS count FROM schema_migrations",
    );
    expect(counts[0]?.count).toBe(1);
  });

  it("persists create, update, query, soft-delete, and restore across restarts", async () => {
    const firstDriver = await SqlJsDriver.create();
    await migrate(firstDriver);
    const firstRepository = new SqliteWorkEntryRepository(firstDriver);
    const created = createWorkEntry({
      id: "restart-entry",
      content: "阶段1 SQLite重启持久化",
      category: "in_progress",
      recordDate: "2026-07-30",
      localOwnerId: "owner",
      deviceId: "device-1",
      now: "2026-07-30T08:00:00.000Z",
    });
    await firstRepository.save(created);
    const updated = updateWorkEntry(
      created,
      { content: "阶段1 SQLite更新持久化", category: "completed" },
      { deviceId: "device-2", now: "2026-07-30T09:00:00.000Z" },
    );
    await firstRepository.save(updated);
    await firstRepository.softDelete(
      created.id,
      "2026-07-30T10:00:00.000Z",
      "device-2",
    );

    const secondDriver = await SqlJsDriver.create(await firstDriver.export());
    await migrate(secondDriver);
    const secondRepository = new SqliteWorkEntryRepository(secondDriver);
    expect(await secondRepository.listByWeek(created.weekId)).toEqual([]);
    expect(await secondRepository.findById(created.id)).toMatchObject({
      content: "阶段1 SQLite更新持久化",
      category: "completed",
      entityVersion: 3,
      deletedAt: "2026-07-30T10:00:00.000Z",
    });

    await secondRepository.restore(
      created.id,
      "2026-07-30T10:05:00.000Z",
      "device-2",
    );
    const thirdDriver = await SqlJsDriver.create(await secondDriver.export());
    await migrate(thirdDriver);
    const thirdRepository = new SqliteWorkEntryRepository(thirdDriver);
    expect(await thirdRepository.listByWeek(created.weekId)).toHaveLength(1);
    expect(await thirdRepository.findById(created.id)).toMatchObject({
      entityVersion: 4,
      deletedAt: null,
    });
    expect(
      await thirdDriver.select("SELECT version FROM schema_migrations"),
    ).toEqual([{ version: 1 }]);
  });
});

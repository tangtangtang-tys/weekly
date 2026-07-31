import { describe, expect, it } from "vitest";
import {
  createWorkEntry,
  generateWeeklyReport,
  getWeekInfo,
  updateWorkEntry,
} from "@weekly/domain";
import { verifyWorkEntryRepository } from "@weekly/repository-contracts/contract";
import { verifyWeeklyReportRepository } from "@weekly/repository-contracts/report-contract";
import {
  backupDatabase,
  migrate,
  restoreDatabase,
  schemaMigrations,
  SqliteWorkEntryRepository,
  SqliteWeeklyReportRepository,
  type SqliteDriver,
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
    expect(versions).toEqual([{ version: 1 }, { version: 2 }]);
    const counts = await target.select<{ count: number }>(
      "SELECT COUNT(*) AS count FROM schema_migrations",
    );
    expect(counts[0]?.count).toBe(2);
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
    ).toEqual([{ version: 1 }, { version: 2 }]);
  });
});

describe("SqliteWeeklyReportRepository contract", () => {
  it("persists report aggregates with the shared contract", () =>
    verifyWeeklyReportRepository(async () => {
      const driver = await SqlJsDriver.create();
      await migrate(driver);
      return new SqliteWeeklyReportRepository(driver);
    }));

  it("upgrades V1 without losing excluded records and persists reports across restart", async () => {
    const driver = await SqlJsDriver.create();
    for (const statement of schemaMigrations[0].statements)
      await driver.execute(statement);
    await driver.execute(
      "INSERT INTO schema_migrations(version,applied_at) VALUES (1,?)",
      ["2026-07-30T08:00:00.000Z"],
    );
    const workEntries = new SqliteWorkEntryRepository(driver);
    const excluded = createWorkEntry({
      id: "excluded-v1",
      content: "保留明确排除状态",
      recordDate: "2026-07-29",
      includeInReport: false,
      localOwnerId: "owner",
      deviceId: "device",
    });
    await workEntries.save(excluded);
    await migrate(driver);
    expect(await workEntries.findById(excluded.id)).toMatchObject({
      includeInReport: false,
    });

    const included = createWorkEntry({
      id: "included-v2",
      content: "生成并持久化周报",
      recordDate: "2026-07-30",
      localOwnerId: "owner",
      deviceId: "device",
    });
    await workEntries.save(included);
    const week = getWeekInfo("2026-07-30");
    const aggregate = generateWeeklyReport([included], week, {
      id: "persisted-report",
    });
    await new SqliteWeeklyReportRepository(driver).save(aggregate);
    const restarted = await SqlJsDriver.create(await driver.export());
    await migrate(restarted);
    expect(
      await new SqliteWeeklyReportRepository(restarted).findByWeek(week.id),
    ).toEqual(aggregate);
  });

  it("rolls back every V2 structure when a migration statement fails", async () => {
    const base = await SqlJsDriver.create();
    for (const statement of schemaMigrations[0].statements)
      await base.execute(statement);
    await base.execute(
      "INSERT INTO schema_migrations(version,applied_at) VALUES (1,?)",
      ["2026-07-30T08:00:00.000Z"],
    );
    const failing: SqliteDriver = {
      execute: async (sql, params) => {
        if (sql.includes("CREATE TABLE IF NOT EXISTS weekly_report_sources")) {
          throw new Error("injected migration failure");
        }
        await base.execute(sql, params);
      },
      select: (sql, params) => base.select(sql, params),
    };
    await expect(migrate(failing)).rejects.toThrow("Schema V2迁移失败");
    expect(
      await base.select(
        "SELECT version FROM schema_migrations ORDER BY version",
      ),
    ).toEqual([{ version: 1 }]);
    expect(
      await base.select<{ count: number }>(
        "SELECT COUNT(*) AS count FROM sqlite_master WHERE type='table' AND name='weekly_reports'",
      ),
    ).toEqual([{ count: 0 }]);
  });
});

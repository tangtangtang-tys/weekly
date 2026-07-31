import {
  MemoryWorkEntryRepository,
  MemoryWeeklyReportRepository,
  type WeeklyReportRepository,
  type WorkEntryRepository,
} from "@weekly/repository-contracts";
import {
  createTauriSqliteDriver,
  getSchemaVersion,
  migrate,
  SqliteWorkEntryRepository,
  SqliteWeeklyReportRepository,
} from "@weekly/local-sqlite";

export interface RepositoryContext {
  repository: WorkEntryRepository;
  reportRepository: WeeklyReportRepository;
  mode: "sqlite" | "memory";
  schemaVersion: number | null;
}

export interface RepositoryFactories {
  memory(): {
    repository: WorkEntryRepository;
    reportRepository: WeeklyReportRepository;
  };
  sqlite(): Promise<{
    repository: WorkEntryRepository;
    reportRepository: WeeklyReportRepository;
    schemaVersion: number;
  }>;
}

const defaultFactories: RepositoryFactories = {
  memory: () => ({
    repository: new MemoryWorkEntryRepository(),
    reportRepository: new MemoryWeeklyReportRepository(),
  }),
  sqlite: async () => {
    const driver = await createTauriSqliteDriver();
    await migrate(driver);
    return {
      repository: new SqliteWorkEntryRepository(driver),
      reportRepository: new SqliteWeeklyReportRepository(driver),
      schemaVersion: await getSchemaVersion(driver),
    };
  },
};

export function detectRepositoryMode(
  runtime: object = globalThis,
): RepositoryContext["mode"] {
  return "__TAURI_INTERNALS__" in runtime ? "sqlite" : "memory";
}

export async function createRepository(
  mode = detectRepositoryMode(),
  factories = defaultFactories,
): Promise<RepositoryContext> {
  if (mode === "memory") {
    return { ...factories.memory(), mode, schemaVersion: null };
  }
  try {
    return { ...(await factories.sqlite()), mode };
  } catch (error) {
    throw new Error("SQLite Repository初始化失败，请重新启动应用", {
      cause: error,
    });
  }
}

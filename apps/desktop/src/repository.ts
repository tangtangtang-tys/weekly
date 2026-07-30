import {
  MemoryWorkEntryRepository,
  type WorkEntryRepository,
} from "@weekly/repository-contracts";
import {
  createTauriSqliteDriver,
  getSchemaVersion,
  migrate,
  SqliteWorkEntryRepository,
} from "@weekly/local-sqlite";

export interface RepositoryContext {
  repository: WorkEntryRepository;
  mode: "sqlite" | "memory";
  schemaVersion: number | null;
}

export interface RepositoryFactories {
  memory(): WorkEntryRepository;
  sqlite(): Promise<{
    repository: WorkEntryRepository;
    schemaVersion: number;
  }>;
}

const defaultFactories: RepositoryFactories = {
  memory: () => new MemoryWorkEntryRepository(),
  sqlite: async () => {
    const driver = await createTauriSqliteDriver();
    await migrate(driver);
    return {
      repository: new SqliteWorkEntryRepository(driver),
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
    return { repository: factories.memory(), mode, schemaVersion: null };
  }
  try {
    return { ...(await factories.sqlite()), mode };
  } catch (error) {
    throw new Error("SQLite Repository初始化失败，请重新启动应用", {
      cause: error,
    });
  }
}

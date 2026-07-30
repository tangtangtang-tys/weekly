export interface SecureCredentialStore {
  set(key: string, value: string): Promise<void>;
  get(key: string): Promise<string | null>;
  remove(key: string): Promise<void>;
}

export type CredentialOperation = "set" | "get" | "remove";

export class SecureCredentialError extends Error {
  readonly name = "SecureCredentialError";
  constructor(
    readonly operation: CredentialOperation,
    options?: ErrorOptions,
  ) {
    super(`系统安全凭据${operationLabels[operation]}失败`, options);
  }
}

const operationLabels: Record<CredentialOperation, string> = {
  set: "写入",
  get: "读取",
  remove: "删除",
};
export class MemorySecureCredentialStore implements SecureCredentialStore {
  private values = new Map<string, string>();
  async set(key: string, value: string): Promise<void> {
    this.values.set(key, value);
  }
  async get(key: string): Promise<string | null> {
    return this.values.get(key) ?? null;
  }
  async remove(key: string): Promise<void> {
    this.values.delete(key);
  }
}

// The production adapter is intentionally a Tauri command boundary so secrets never enter SQLite.
export class TauriSecureCredentialStore implements SecureCredentialStore {
  constructor(
    private readonly invoke: <T>(
      command: string,
      args: Record<string, unknown>,
    ) => Promise<T>,
  ) {}
  set(key: string, value: string): Promise<void> {
    return this.run("set", "credential_set", { key, value });
  }
  get(key: string): Promise<string | null> {
    return this.run("get", "credential_get", { key });
  }
  remove(key: string): Promise<void> {
    return this.run("remove", "credential_remove", { key });
  }

  private async run<T>(
    operation: CredentialOperation,
    command: string,
    args: Record<string, unknown>,
  ): Promise<T> {
    try {
      return await this.invoke<T>(command, args);
    } catch (cause) {
      throw new SecureCredentialError(operation, { cause });
    }
  }
}

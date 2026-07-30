export interface SyncMutation {
  mutationId: string;
  entityType: "work_entry";
  entityId: string;
  baseVersion: number | null;
  payload: unknown;
}
export type PushResult =
  | { status: "accepted"; serverVersion: number }
  | { status: "conflict"; serverVersion: number }
  | { status: "offline" };
export interface PullResult {
  cursor: string;
  changes: unknown[];
}
export interface SyncGateway {
  push(mutation: SyncMutation): Promise<PushResult>;
  pull(cursor: string | null): Promise<PullResult>;
}

export class MockSyncGateway implements SyncGateway {
  private online = true;
  private version = 0;
  private readonly mutations = new Map<string, PushResult>();
  setOnline(online: boolean): void {
    this.online = online;
  }
  async push(mutation: SyncMutation): Promise<PushResult> {
    if (!this.online) return { status: "offline" };
    const duplicate = this.mutations.get(mutation.mutationId);
    if (duplicate) return duplicate;
    const result: PushResult =
      mutation.baseVersion !== null && mutation.baseVersion !== this.version
        ? { status: "conflict", serverVersion: this.version }
        : { status: "accepted", serverVersion: ++this.version };
    this.mutations.set(mutation.mutationId, result);
    return result;
  }
  async pull(cursor: string | null): Promise<PullResult> {
    return {
      cursor: String(this.version),
      changes:
        cursor === String(this.version)
          ? []
          : [{ serverVersion: this.version }],
    };
  }
}

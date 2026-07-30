import type { WorkEntry } from "@weekly/domain";

export interface WorkEntryRepository {
  save(entry: WorkEntry): Promise<void>;
  findById(id: string): Promise<WorkEntry | null>;
  listAll(): Promise<WorkEntry[]>;
  listByWeek(weekId: string): Promise<WorkEntry[]>;
  softDelete(id: string, deletedAt: string, deviceId: string): Promise<void>;
  restore(id: string, restoredAt: string, deviceId: string): Promise<void>;
}

export class MemoryWorkEntryRepository implements WorkEntryRepository {
  private readonly entries = new Map<string, WorkEntry>();
  async save(entry: WorkEntry): Promise<void> {
    this.entries.set(entry.id, structuredClone(entry));
  }
  async findById(id: string): Promise<WorkEntry | null> {
    return structuredClone(this.entries.get(id) ?? null);
  }
  async listAll(): Promise<WorkEntry[]> {
    return [...this.entries.values()]
      .filter((entry) => !entry.deletedAt)
      .sort(compareEntries)
      .map((entry) => structuredClone(entry));
  }
  async listByWeek(weekId: string): Promise<WorkEntry[]> {
    return [...this.entries.values()]
      .filter((e) => e.weekId === weekId && !e.deletedAt)
      .sort(compareEntries)
      .map((e) => structuredClone(e));
  }
  async softDelete(
    id: string,
    deletedAt: string,
    deviceId: string,
  ): Promise<void> {
    const entry = this.entries.get(id);
    if (!entry || entry.deletedAt) return;
    this.entries.set(id, {
      ...entry,
      deletedAt,
      updatedAt: deletedAt,
      lastModifiedDeviceId: deviceId,
      entityVersion: entry.entityVersion + 1,
    });
  }
  async restore(
    id: string,
    restoredAt: string,
    deviceId: string,
  ): Promise<void> {
    const entry = this.entries.get(id);
    if (!entry?.deletedAt) return;
    this.entries.set(id, {
      ...entry,
      deletedAt: null,
      updatedAt: restoredAt,
      lastModifiedDeviceId: deviceId,
      entityVersion: entry.entityVersion + 1,
    });
  }
}

function compareEntries(left: WorkEntry, right: WorkEntry): number {
  return (
    left.sortOrder - right.sortOrder ||
    left.createdAt.localeCompare(right.createdAt)
  );
}

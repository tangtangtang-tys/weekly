import { expect } from "vitest";
import { createWorkEntry } from "@weekly/domain";
import type { WorkEntryRepository } from "./index";

export async function verifyWorkEntryRepository(
  factory: () => Promise<WorkEntryRepository>,
): Promise<void> {
  const repository = await factory();
  const entry = createWorkEntry({
    id: "contract-entry",
    content: "Repository契约验证",
    recordDate: "2026-07-29",
    localOwnerId: "owner",
    deviceId: "device",
    now: "2026-07-29T08:00:00.000Z",
  });
  await repository.save(entry);
  expect(await repository.findById(entry.id)).toEqual(entry);
  expect(await repository.listAll()).toEqual([entry]);
  expect(await repository.listByWeek(entry.weekId)).toEqual([entry]);
  const updated = {
    ...entry,
    content: "Repository更新契约验证",
    category: "completed" as const,
    entityVersion: 2,
    updatedAt: "2026-07-29T08:30:00.000Z",
  };
  await repository.save(updated);
  expect(await repository.findById(entry.id)).toEqual(updated);
  expect(await repository.listByWeek(entry.weekId)).toEqual([updated]);
  await repository.softDelete(entry.id, "2026-07-29T09:00:00.000Z", "device-2");
  expect(await repository.listByWeek(entry.weekId)).toEqual([]);
  expect(await repository.findById(entry.id)).toMatchObject({
    deletedAt: "2026-07-29T09:00:00.000Z",
    entityVersion: 3,
    lastModifiedDeviceId: "device-2",
  });
  expect(await repository.listAll()).toEqual([]);
  await repository.restore(entry.id, "2026-07-29T09:05:00.000Z", "device-2");
  expect(await repository.findById(entry.id)).toMatchObject({
    deletedAt: null,
    entityVersion: 4,
    updatedAt: "2026-07-29T09:05:00.000Z",
  });
  expect(await repository.listByWeek(entry.weekId)).toHaveLength(1);
}

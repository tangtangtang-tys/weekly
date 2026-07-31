import { invoke } from "@tauri-apps/api/core";
import { createWorkEntry, type WorkEntry } from "@weekly/domain";
import type { WorkEntryRepository } from "@weekly/repository-contracts";
import { TauriSecureCredentialStore } from "@weekly/secure-credential";

const probeId = "019857c0-a980-7000-8000-000000000001";
const probeOwnerId = "019857c0-a980-7000-8000-000000000002";
const probeDeviceId = "019857c0-a980-7000-8000-000000000003";
const credentialKey = "stage0-verification";

export type PersistencePhase =
  | "created"
  | "restarted_and_updated"
  | "update_persisted_and_soft_deleted"
  | "complete";

export interface NativeVerificationResult {
  phase: PersistencePhase;
  repositoryMode: "sqlite";
  migrationApplied: boolean;
  databaseFileExists: boolean;
  databaseOutsideSourceDirectory: boolean;
  databaseFileName: "weekly.db";
  credentialWrite: boolean;
  credentialRead: boolean;
  credentialRemove: boolean;
}

interface NativeEnvironmentResult {
  databaseFileExists: boolean;
  databaseOutsideSourceDirectory: boolean;
  databaseFileName: "weekly.db";
}

export async function runNativeVerification(
  repository: WorkEntryRepository,
  schemaVersion: number | null,
): Promise<NativeVerificationResult> {
  const phase = await advancePersistenceProbe(repository);
  const credential = await verifyCredentialStore();
  const environment =
    await invoke<NativeEnvironmentResult>("stage0_environment");
  const result: NativeVerificationResult = {
    phase,
    repositoryMode: "sqlite",
    migrationApplied: schemaVersion === 2,
    ...environment,
    ...credential,
  };
  await invoke("stage0_record_verification", { result });
  console.info("stage0 native verification", {
    phase: result.phase,
    passed: Object.values(result).every(Boolean),
  });
  return result;
}

async function advancePersistenceProbe(
  repository: WorkEntryRepository,
): Promise<PersistencePhase> {
  const existing = await repository.findById(probeId);
  if (!existing) {
    await repository.save(
      createWorkEntry({
        id: probeId,
        localOwnerId: probeOwnerId,
        deviceId: probeDeviceId,
        content: "阶段0本地持久化验证记录",
        category: "in_progress",
        recordDate: "2026-07-29",
      }),
    );
    return "created";
  }
  if (existing.deletedAt) return "complete";
  if (existing.entityVersion === 1) {
    const updated: WorkEntry = {
      ...existing,
      content: "阶段0本地持久化更新验证记录",
      category: "completed",
      entityVersion: 2,
      updatedAt: new Date().toISOString(),
    };
    await repository.save(updated);
    const persisted = await repository.findById(probeId);
    if (persisted?.entityVersion !== 2 || persisted.category !== "completed") {
      throw new Error("SQLite工作记录更新后查询验证失败");
    }
    return "restarted_and_updated";
  }
  await repository.softDelete(probeId, new Date().toISOString(), probeDeviceId);
  const deleted = await repository.findById(probeId);
  if (!deleted?.deletedAt || deleted.entityVersion !== 3) {
    throw new Error("SQLite工作记录软删除验证失败");
  }
  return "update_persisted_and_soft_deleted";
}

async function verifyCredentialStore(): Promise<{
  credentialWrite: boolean;
  credentialRead: boolean;
  credentialRemove: boolean;
}> {
  const store = new TauriSecureCredentialStore(invoke);
  const value = crypto.randomUUID();
  await store.set(credentialKey, value);
  const credentialWrite = true;
  const credentialRead = (await store.get(credentialKey)) === value;
  await store.remove(credentialKey);
  const credentialRemove = (await store.get(credentialKey)) === null;
  return { credentialWrite, credentialRead, credentialRemove };
}

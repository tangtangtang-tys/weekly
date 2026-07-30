import { describe, expect, it, vi } from "vitest";
import {
  MemorySecureCredentialStore,
  SecureCredentialError,
  TauriSecureCredentialStore,
} from "./index";

describe("SecureCredentialStore", () => {
  it("writes, reads and removes using the memory contract", async () => {
    const store = new MemorySecureCredentialStore();
    await store.set("api", "test-secret");
    expect(await store.get("api")).toBe("test-secret");
    await store.remove("api");
    expect(await store.get("api")).toBeNull();
  });

  it("maps Tauri commands without exposing the secret in errors", async () => {
    const invoke = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce("test-secret")
      .mockResolvedValueOnce(undefined);
    const store = new TauriSecureCredentialStore(invoke);
    await store.set("api", "test-secret");
    expect(await store.get("api")).toBe("test-secret");
    await store.remove("api");
    expect(invoke.mock.calls.map(([command]) => command)).toEqual([
      "credential_set",
      "credential_get",
      "credential_remove",
    ]);

    const failing = new TauriSecureCredentialStore(
      vi.fn().mockRejectedValue(new Error("backend contained test-secret")),
    );
    const error = await failing
      .set("api", "test-secret")
      .catch((cause) => cause);
    expect(error).toBeInstanceOf(SecureCredentialError);
    expect(String(error)).not.toContain("test-secret");
  });
});

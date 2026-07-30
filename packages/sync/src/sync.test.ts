import { describe, expect, it } from "vitest";
import { MockSyncGateway } from "./index";
describe("MockSyncGateway", () => {
  it("supports idempotency, offline and conflict simulation", async () => {
    const gateway = new MockSyncGateway();
    const mutation = {
      mutationId: "m1",
      entityType: "work_entry" as const,
      entityId: "e1",
      baseVersion: null,
      payload: {},
    };
    expect(await gateway.push(mutation)).toEqual({
      status: "accepted",
      serverVersion: 1,
    });
    expect(await gateway.push(mutation)).toEqual({
      status: "accepted",
      serverVersion: 1,
    });
    expect(
      await gateway.push({ ...mutation, mutationId: "m2", baseVersion: 0 }),
    ).toEqual({ status: "conflict", serverVersion: 1 });
    gateway.setOnline(false);
    expect(await gateway.push({ ...mutation, mutationId: "m3" })).toEqual({
      status: "offline",
    });
  });
});

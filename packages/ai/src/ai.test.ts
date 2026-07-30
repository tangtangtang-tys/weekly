import { describe, expect, it } from "vitest";
import { createWorkEntry } from "@weekly/domain";
import { MockAiProvider } from "./index";

const entry = createWorkEntry({
  id: "1",
  content: "完成架构验证",
  category: "completed",
  recordDate: "2026-07-29",
  localOwnerId: "o",
  deviceId: "d",
});
describe("MockAiProvider", () => {
  it.each(["failure", "unknown"] as const)(
    "returns %s without retrying",
    async (mode) =>
      expect(
        await new MockAiProvider(mode).generate({ entries: [entry] }),
      ).toMatchObject({ outcome: mode }),
  );
  it("generates only from provided entries", async () =>
    expect(
      (await new MockAiProvider().generate({ entries: [entry] })).markdown,
    ).toContain(entry.content));
  it("supports cancellation", async () => {
    const controller = new AbortController();
    const promise = new MockAiProvider("success", 20).generate({
      entries: [entry],
      signal: controller.signal,
    });
    controller.abort();
    await expect(promise).rejects.toMatchObject({ name: "AbortError" });
  });
});

import { describe, it } from "vitest";
import { MemoryWorkEntryRepository } from "./index";
import { verifyWorkEntryRepository } from "./contract";

describe("MemoryWorkEntryRepository contract", () => {
  it("passes the shared contract", () =>
    verifyWorkEntryRepository(async () => new MemoryWorkEntryRepository()));
});

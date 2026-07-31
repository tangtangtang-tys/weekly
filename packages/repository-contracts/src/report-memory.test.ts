import { describe, it } from "vitest";
import { MemoryWeeklyReportRepository } from "./index";
import { verifyWeeklyReportRepository } from "./report-contract";

describe("MemoryWeeklyReportRepository contract", () => {
  it("persists complete report aggregates", () =>
    verifyWeeklyReportRepository(
      async () => new MemoryWeeklyReportRepository(),
    ));
});

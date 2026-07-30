import { describe, expect, it } from "vitest";
import { createWorkEntry } from "@weekly/domain";
import {
  filterWorkEntries,
  formatDateRange,
  hasActiveFilters,
  hasPotentialDuplicate,
  parseProjectTags,
  shouldSubmitEntry,
} from "./workbench";

const completed = createWorkEntry({
  id: "completed",
  content: "完成设备测试账号反激活方案评审，明确MVP范围及三端链路。",
  category: "completed",
  recordDate: "2026-07-29",
  projectTagIds: ["设备平台"],
  localOwnerId: "owner",
  deviceId: "device",
});
const risk = createWorkEntry({
  id: "risk",
  content: "固件版本命名规则仍需确认",
  category: "risk",
  recordDate: "2026-07-30",
  projectTagIds: ["固件"],
  includeInReport: false,
  localOwnerId: "owner",
  deviceId: "device",
});

describe("workbench interactions", () => {
  it("submits Enter but not Shift+Enter or IME composition Enter", () => {
    expect(
      shouldSubmitEntry({ key: "Enter", shiftKey: false, isComposing: false }),
    ).toBe(true);
    expect(
      shouldSubmitEntry({ key: "Enter", shiftKey: true, isComposing: false }),
    ).toBe(false);
    expect(
      shouldSubmitEntry({ key: "Enter", shiftKey: false, isComposing: true }),
    ).toBe(false);
  });

  it("parses at most user-entered unique comma-separated project tags", () => {
    expect(parseProjectTags("设备平台，MVP, 设备平台 , ")).toEqual([
      "设备平台",
      "MVP",
    ]);
  });

  it("filters by category, inclusion, project tag, and keyword", () => {
    expect(
      filterWorkEntries([completed, risk], {
        category: "completed",
        includedOnly: true,
        projectTag: "设备平台",
        keyword: "MVP",
      }),
    ).toEqual([completed]);
    expect(
      filterWorkEntries([completed, risk], {
        category: "risk",
        includedOnly: true,
        projectTag: "",
        keyword: "",
      }),
    ).toEqual([]);
  });

  it("distinguishes active filters and potential duplicates", () => {
    expect(
      hasActiveFilters({
        category: "all",
        includedOnly: false,
        projectTag: "",
        keyword: "",
      }),
    ).toBe(false);
    expect(hasPotentialDuplicate([completed], ` ${completed.content} `)).toBe(
      true,
    );
  });

  it("formats ordinary and cross-year date ranges", () => {
    expect(formatDateRange("2026-07-27", "2026-08-02")).toBe(
      "7月27日 - 8月2日",
    );
    expect(formatDateRange("2026-12-28", "2027-01-03")).toBe(
      "2026年12月28日 - 2027年1月3日",
    );
  });
});

import { describe, expect, it } from "vitest";
import {
  createWorkEntry,
  generateWeeklyReport,
  getWeekInfo,
} from "@weekly/domain";
import {
  editorJsonToMarkdown,
  weeklyReportFileName,
  weeklyReportToHtml,
  weeklyReportToMarkdown,
  weeklyReportToPlainText,
} from "./index";
describe("Tiptap JSON markdown derivation", () => {
  it("preserves headings, lists and bold text", () => {
    expect(
      editorJsonToMarkdown({
        type: "doc",
        content: [
          {
            type: "heading",
            attrs: { level: 2 },
            content: [{ type: "text", text: "本周完成" }],
          },
          {
            type: "bulletList",
            content: [
              {
                type: "listItem",
                content: [
                  {
                    type: "paragraph",
                    content: [
                      { type: "text", text: "架构", marks: [{ type: "bold" }] },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      }),
    ).toBe("## 本周完成\n\n- **架构**");
  });
});

describe("weekly report serialization", () => {
  const aggregate = generateWeeklyReport(
    [
      createWorkEntry({
        id: "entry",
        content: "完成设备方案评审",
        recordDate: "2026-07-29",
        localOwnerId: "owner",
        deviceId: "device",
      }),
    ],
    getWeekInfo("2026-07-29"),
    { id: "report" },
  );

  it("exports public content without internal fields", () => {
    expect(weeklyReportToMarkdown(aggregate)).toContain("## 一、本周完成");
    expect(weeklyReportToPlainText(aggregate)).toContain("完成设备方案评审");
    expect(weeklyReportToHtml(aggregate)).toContain("<article>");
    expect(weeklyReportToMarkdown(aggregate)).not.toContain("report");
    expect(weeklyReportFileName(aggregate, "md")).toBe(
      "周简_2026年第31周_20260727-20260802.md",
    );
  });
});

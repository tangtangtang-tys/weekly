import { describe, expect, it } from "vitest";
import { editorJsonToMarkdown } from "./index";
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

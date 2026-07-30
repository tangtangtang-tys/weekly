import type { JSONContent } from "@tiptap/core";

export type EditorDocument = JSONContent;
export function editorJsonToMarkdown(document: EditorDocument): string {
  return renderNode(document).trim();
}
function renderNode(node: JSONContent): string {
  if (node.type === "text")
    return `${node.marks?.some((mark) => mark.type === "bold") ? "**" : ""}${node.text ?? ""}${node.marks?.some((mark) => mark.type === "bold") ? "**" : ""}`;
  const content = (node.content ?? [])
    .map(renderNode)
    .join(node.type === "bulletList" || node.type === "orderedList" ? "" : "");
  if (node.type === "heading")
    return `${"#".repeat(Number(node.attrs?.level ?? 1))} ${content}\n\n`;
  if (node.type === "paragraph") return `${content}\n\n`;
  if (node.type === "bulletList")
    return (
      (node.content ?? [])
        .map((child) => `- ${renderNode(child).trim()}\n`)
        .join("") + "\n"
    );
  if (node.type === "orderedList")
    return (
      (node.content ?? [])
        .map((child, index) => `${index + 1}. ${renderNode(child).trim()}\n`)
        .join("") + "\n"
    );
  return content;
}

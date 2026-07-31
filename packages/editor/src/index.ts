import type { JSONContent } from "@tiptap/core";
import type { WeeklyReportAggregate } from "@weekly/domain";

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

export function weeklyReportToMarkdown(
  aggregate: WeeklyReportAggregate,
): string {
  const sections = [...aggregate.sections]
    .filter((section) => !section.deletedAt)
    .sort((left, right) => left.sortOrder - right.sortOrder)
    .map(
      (section, index) =>
        `## ${chineseNumber(index + 1)}、${section.title}\n\n${section.content.trim()}`,
    );
  return [
    `# ${aggregate.report.title}`,
    `周期：${aggregate.report.weekStart} ～ ${aggregate.report.weekEnd}`,
    ...sections,
  ].join("\n\n");
}

export function weeklyReportToPlainText(
  aggregate: WeeklyReportAggregate,
): string {
  return weeklyReportToMarkdown(aggregate)
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^[-*]\s+/gm, "• ")
    .replace(/\*\*(.*?)\*\*/g, "$1");
}

export function weeklyReportToHtml(aggregate: WeeklyReportAggregate): string {
  const sections = [...aggregate.sections]
    .filter((section) => !section.deletedAt)
    .sort((left, right) => left.sortOrder - right.sortOrder)
    .map(
      (section, index) =>
        `<h2>${chineseNumber(index + 1)}、${escapeHtml(section.title)}</h2>${markdownLinesToHtml(section.content)}`,
    )
    .join("");
  return `<article><h1>${escapeHtml(aggregate.report.title)}</h1><p>周期：${aggregate.report.weekStart} ～ ${aggregate.report.weekEnd}</p>${sections}</article>`;
}

export function weeklyReportFileName(
  aggregate: WeeklyReportAggregate,
  extension: "md" | "txt",
): string {
  const match = aggregate.report.title.match(/第\s*(\d+)\s*周/);
  const week = (match?.[1] ?? "00").padStart(2, "0");
  return `周简_${aggregate.report.weekStart.slice(0, 4)}年第${week}周_${aggregate.report.weekStart.replaceAll("-", "")}-${aggregate.report.weekEnd.replaceAll("-", "")}.${extension}`;
}

function markdownLinesToHtml(markdown: string): string {
  const lines = markdown.trim().split("\n");
  let inList = false;
  const html: string[] = [];
  for (const line of lines) {
    if (line.startsWith("### ")) {
      if (inList) html.push("</ul>");
      inList = false;
      html.push(`<h3>${escapeHtml(line.slice(4))}</h3>`);
    } else if (line.startsWith("- ")) {
      if (!inList) html.push("<ul>");
      inList = true;
      html.push(`<li>${escapeHtml(line.slice(2))}</li>`);
    } else if (line.trim()) {
      if (inList) html.push("</ul>");
      inList = false;
      html.push(`<p>${escapeHtml(line)}</p>`);
    }
  }
  if (inList) html.push("</ul>");
  return html.join("");
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character]!,
  );
}

function chineseNumber(value: number): string {
  return ["零", "一", "二", "三", "四"][value] ?? String(value);
}

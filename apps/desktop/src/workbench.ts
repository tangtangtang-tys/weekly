import type { WorkEntry, WorkEntryCategory } from "@weekly/domain";

export type CategoryFilter = "all" | WorkEntryCategory;

export interface WorkEntryFilters {
  category: CategoryFilter;
  includedOnly: boolean;
  projectTag: string;
  keyword: string;
}

export interface SubmitKeyboardEvent {
  key: string;
  shiftKey: boolean;
  isComposing: boolean;
}

export function shouldSubmitEntry(event: SubmitKeyboardEvent): boolean {
  return event.key === "Enter" && !event.shiftKey && !event.isComposing;
}

export function parseProjectTags(value: string): string[] {
  return [
    ...new Set(
      value
        .split(/[,，]/)
        .map((tag) => tag.trim())
        .filter(Boolean),
    ),
  ];
}

export function filterWorkEntries(
  entries: WorkEntry[],
  filters: WorkEntryFilters,
): WorkEntry[] {
  const keyword = filters.keyword.trim().toLocaleLowerCase("zh-CN");
  return entries.filter((entry) => {
    if (filters.category !== "all" && entry.category !== filters.category)
      return false;
    if (filters.includedOnly && !entry.includeInReport) return false;
    if (filters.projectTag && !entry.projectTagIds.includes(filters.projectTag))
      return false;
    if (
      keyword &&
      !entry.content.toLocaleLowerCase("zh-CN").includes(keyword) &&
      !entry.projectTagIds.some((tag) =>
        tag.toLocaleLowerCase("zh-CN").includes(keyword),
      )
    ) {
      return false;
    }
    return true;
  });
}

export function hasPotentialDuplicate(
  entries: WorkEntry[],
  content: string,
  exceptId?: string,
): boolean {
  const normalized = content.trim().replace(/\s+/g, " ");
  if (!normalized) return false;
  return entries.some(
    (entry) =>
      entry.id !== exceptId &&
      entry.content.replace(/\s+/g, " ") === normalized,
  );
}

export function hasActiveFilters(filters: WorkEntryFilters): boolean {
  return (
    filters.category !== "all" ||
    filters.includedOnly ||
    Boolean(filters.projectTag) ||
    Boolean(filters.keyword.trim())
  );
}

export function isFutureWeek(
  selectedStartDate: string,
  currentStartDate: string,
): boolean {
  return selectedStartDate > currentStartDate;
}

export function formatDateRange(startDate: string, endDate: string): string {
  const start = parseDisplayDate(startDate);
  const end = parseDisplayDate(endDate);
  if (start.year === end.year) {
    return `${start.month}月${start.day}日 - ${end.month}月${end.day}日`;
  }
  return `${start.year}年${start.month}月${start.day}日 - ${end.year}年${end.month}月${end.day}日`;
}

function parseDisplayDate(value: string): {
  year: number;
  month: number;
  day: number;
} {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) throw new Error("日期范围格式无效");
  return { year, month, day };
}

export const workEntryCategories = [
  "completed",
  "in_progress",
  "risk",
  "next_plan",
] as const;

export * from "./weekly-report";

export type WorkEntryCategory = (typeof workEntryCategories)[number];
export type WeekStartDay = 1 | 7;
export type SyncStatus =
  "local_only" | "pending" | "synced" | "failed" | "conflict";

export interface WeekInfo {
  id: string;
  startDate: string;
  endDate: string;
  weekNumber: number;
  weekYear: number;
  weekStartDay: WeekStartDay;
}

export interface WorkEntry {
  id: string;
  localOwnerId: string;
  userId: string | null;
  createdByDeviceId: string;
  lastModifiedDeviceId: string;
  entityVersion: number;
  serverVersion: number | null;
  syncStatus: SyncStatus;
  lastSyncedAt: string | null;
  content: string;
  category: WorkEntryCategory;
  recordDate: string;
  weekId: string;
  projectTagIds: string[];
  includeInReport: boolean;
  sourceType: "manual";
  sourceRef: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface CreateWorkEntryInput {
  content: string;
  category?: WorkEntryCategory;
  recordDate: string;
  projectTagIds?: string[];
  includeInReport?: boolean;
  localOwnerId: string;
  deviceId: string;
  weekStartDay?: WeekStartDay;
  timeZone?: string;
  sortOrder?: number;
  id?: string;
  now?: string;
}

export interface UpdateWorkEntryInput {
  content?: string;
  category?: WorkEntryCategory;
  recordDate?: string;
  projectTagIds?: string[];
  includeInReport?: boolean;
  sortOrder?: number;
}

export interface UpdateWorkEntryOptions {
  deviceId: string;
  weekStartDay?: WeekStartDay;
  timeZone?: string;
  now?: string;
}

export function assertWorkEntry(
  input: Pick<CreateWorkEntryInput, "content" | "projectTagIds">,
): void {
  const content = input.content.trim();
  if (content.length < 1 || content.length > 2000) {
    throw new Error("工作内容必须为1到2000个字符");
  }
  const tags = input.projectTagIds ?? [];
  if (tags.length > 5) throw new Error("项目标签最多5个");
  if (tags.some((tag) => !tag.trim())) throw new Error("项目标签不能为空");
  if (new Set(tags.map((tag) => tag.trim())).size !== tags.length) {
    throw new Error("项目标签不能重复");
  }
}

export function normalizeRecordDate(
  value: string,
  timeZone = resolvedTimeZone(),
): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    parseDate(value);
    return value;
  }
  const instant = new Date(value);
  if (Number.isNaN(instant.valueOf())) throw new Error("记录日期无效");
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(instant);
    const values = Object.fromEntries(
      parts.map((part) => [part.type, part.value]),
    );
    const date = `${values.year}-${values.month}-${values.day}`;
    parseDate(date);
    return date;
  } catch (error) {
    if (error instanceof RangeError) throw new Error("时区无效");
    throw error;
  }
}

export function getWeekInfo(
  recordDate: string,
  weekStartDay: WeekStartDay = 1,
  timeZone = resolvedTimeZone(),
): WeekInfo {
  const localDate = normalizeRecordDate(recordDate, timeZone);
  const date = parseDate(localDate);
  const day = date.getUTCDay() || 7;
  const offset = weekStartDay === 1 ? day - 1 : day % 7;
  const start = addUtcDays(date, -offset);
  const end = addUtcDays(start, 6);

  let weekYear = start.getUTCFullYear();
  let firstWeekStart = firstWeekStartForYear(weekYear, weekStartDay);
  if (start < firstWeekStart) {
    weekYear -= 1;
    firstWeekStart = firstWeekStartForYear(weekYear, weekStartDay);
  } else {
    const nextFirstWeekStart = firstWeekStartForYear(
      weekYear + 1,
      weekStartDay,
    );
    if (start >= nextFirstWeekStart) {
      weekYear += 1;
      firstWeekStart = nextFirstWeekStart;
    }
  }
  const weekNumber =
    Math.floor((start.valueOf() - firstWeekStart.valueOf()) / 604_800_000) + 1;
  const startDate = formatUtcDate(start);
  return {
    id: `week:${startDate}:${weekStartDay}`,
    startDate,
    endDate: formatUtcDate(end),
    weekNumber,
    weekYear,
    weekStartDay,
  };
}

export function getWeekId(
  recordDate: string,
  weekStartDay: WeekStartDay = 1,
  timeZone = resolvedTimeZone(),
): string {
  return getWeekInfo(recordDate, weekStartDay, timeZone).id;
}

export function shiftWeek(week: WeekInfo, amount: number): WeekInfo {
  if (!Number.isInteger(amount)) throw new Error("周偏移量必须为整数");
  return getWeekInfo(
    formatUtcDate(addUtcDays(parseDate(week.startDate), amount * 7)),
    week.weekStartDay,
    "UTC",
  );
}

export function createWorkEntry(input: CreateWorkEntryInput): WorkEntry {
  const projectTagIds = normalizeTags(input.projectTagIds ?? []);
  assertWorkEntry({ content: input.content, projectTagIds });
  const now = input.now ?? new Date().toISOString();
  const recordDate = normalizeRecordDate(input.recordDate, input.timeZone);
  return {
    id: input.id ?? crypto.randomUUID(),
    localOwnerId: input.localOwnerId,
    userId: null,
    createdByDeviceId: input.deviceId,
    lastModifiedDeviceId: input.deviceId,
    entityVersion: 1,
    serverVersion: null,
    syncStatus: "local_only",
    lastSyncedAt: null,
    content: input.content.trim(),
    category: input.category ?? "completed",
    recordDate,
    weekId: getWeekId(recordDate, input.weekStartDay ?? 1, input.timeZone),
    projectTagIds,
    includeInReport: input.includeInReport ?? true,
    sourceType: "manual",
    sourceRef: null,
    sortOrder: assertSortOrder(input.sortOrder ?? 0),
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
}

export function updateWorkEntry(
  entry: WorkEntry,
  input: UpdateWorkEntryInput,
  options: UpdateWorkEntryOptions,
): WorkEntry {
  const content = (input.content ?? entry.content).trim();
  const projectTagIds = normalizeTags(
    input.projectTagIds ?? entry.projectTagIds,
  );
  assertWorkEntry({ content, projectTagIds });
  const recordDate = normalizeRecordDate(
    input.recordDate ?? entry.recordDate,
    options.timeZone,
  );
  const next: WorkEntry = {
    ...entry,
    content,
    category: input.category ?? entry.category,
    recordDate,
    weekId: getWeekId(recordDate, options.weekStartDay ?? 1, options.timeZone),
    projectTagIds,
    includeInReport: input.includeInReport ?? entry.includeInReport,
    sortOrder: assertSortOrder(input.sortOrder ?? entry.sortOrder),
  };
  if (sameEditableFields(entry, next)) return entry;
  return {
    ...next,
    entityVersion: entry.entityVersion + 1,
    lastModifiedDeviceId: options.deviceId,
    syncStatus: "local_only",
    lastSyncedAt: null,
    updatedAt: options.now ?? new Date().toISOString(),
  };
}

function sameEditableFields(left: WorkEntry, right: WorkEntry): boolean {
  return (
    left.content === right.content &&
    left.category === right.category &&
    left.recordDate === right.recordDate &&
    left.weekId === right.weekId &&
    left.includeInReport === right.includeInReport &&
    left.sortOrder === right.sortOrder &&
    left.projectTagIds.length === right.projectTagIds.length &&
    left.projectTagIds.every((tag, index) => tag === right.projectTagIds[index])
  );
}

function normalizeTags(tags: string[]): string[] {
  return tags.map((tag) => tag.trim());
}

function assertSortOrder(value: number): number {
  if (!Number.isInteger(value) || value < 0) throw new Error("排序值无效");
  return value;
}

function resolvedTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

function firstWeekStartForYear(year: number, weekStartDay: WeekStartDay): Date {
  const januaryFourth = new Date(Date.UTC(year, 0, 4));
  const day = januaryFourth.getUTCDay() || 7;
  const offset = weekStartDay === 1 ? day - 1 : day % 7;
  return addUtcDays(januaryFourth, -offset);
}

function addUtcDays(date: Date, amount: number): Date {
  const result = new Date(date.valueOf());
  result.setUTCDate(result.getUTCDate() + amount);
  return result;
}

function formatUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function parseDate(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("记录日期格式无效");
  const date = new Date(`${value}T00:00:00.000Z`);
  if (
    Number.isNaN(date.valueOf()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    throw new Error("记录日期无效");
  }
  return date;
}

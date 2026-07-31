<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  shallowRef,
  watch,
} from "vue";
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleAlert,
  Clipboard,
  Copy,
  Database,
  FilterX,
  Info,
  ListTodo,
  LoaderCircle,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Settings,
  SlidersHorizontal,
  Tag,
  Trash2,
  X,
} from "lucide-vue-next";
import {
  createWorkEntry,
  getWeekInfo,
  shiftWeek,
  updateWorkEntry,
  type WeekInfo,
  type WorkEntry,
  type WorkEntryCategory,
  reportSectionOrder,
  reportSectionTitles,
  sourceEntriesChanged,
  type WeeklyReportAggregate,
} from "@weekly/domain";
import { WeeklyReportApplication } from "@weekly/application";
import {
  weeklyReportFileName,
  weeklyReportToHtml,
  weeklyReportToMarkdown,
  weeklyReportToPlainText,
} from "@weekly/editor";
import OnboardingDialog from "./components/OnboardingDialog.vue";
import WeeklyReportPane from "./components/WeeklyReportPane.vue";
import {
  defaultPreferences,
  loadPreferences,
  savePreferences,
  type AppPreferences,
} from "./preferences";
import { createRepository, type RepositoryContext } from "./repository";
import {
  filterWorkEntries,
  formatDateRange,
  hasActiveFilters,
  hasPotentialDuplicate,
  isFutureWeek,
  parseProjectTags,
  shouldSubmitEntry,
  type WorkEntryFilters,
} from "./workbench";
import { runNativeVerification } from "./native-verification";

const categories: { value: WorkEntryCategory; label: string }[] = [
  { value: "completed", label: "已完成" },
  { value: "in_progress", label: "进行中" },
  { value: "risk", label: "风险与问题" },
  { value: "next_plan", label: "下周计划" },
];
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date());

const preferences = ref<AppPreferences>(loadPreferences(localStorage));
const settingsDraft = ref<AppPreferences>({ ...preferences.value });
const showOnboarding = ref(!preferences.value.onboardingCompleted);
const showSettings = ref(false);
const context = shallowRef<RepositoryContext | null>(null);
const reportApplication = shallowRef<WeeklyReportApplication | null>(null);
const entries = ref<WorkEntry[]>([]);
const reportDraft = ref<WeeklyReportAggregate | null>(null);
const persistedReport = ref<WeeklyReportAggregate | null>(null);
const reportSaveState = ref<"idle" | "saving" | "saved" | "error">("idle");
const reportBusy = ref(false);
const compactPane = ref<"records" | "report">("records");
let reportSaveTimer: ReturnType<typeof setTimeout> | null = null;
let reportEditToken = 0;
let reportSaveInFlight = false;
const reportSaveWaiters: Array<() => void> = [];
const selectedWeek = ref<WeekInfo>(
  getWeekInfo(today, preferences.value.weekStartDay, timeZone),
);
const appState = ref<"loading" | "ready" | "saving" | "error">("loading");
const errorMessage = ref("");
const feedback = ref("");

const content = ref("");
const category = ref<WorkEntryCategory>("completed");
const recordDate = ref(today);
const projectTagsText = ref("");
const includeInReport = ref(true);
const composerExpanded = ref(false);
const isComposing = ref(false);
const composerError = ref("");

const filters = reactive<WorkEntryFilters>({
  category: "all",
  includedOnly: false,
  projectTag: "",
  keyword: "",
});

interface EditDraft {
  content: string;
  category: WorkEntryCategory;
  recordDate: string;
  projectTagsText: string;
  includeInReport: boolean;
}

const editingId = ref<string | null>(null);
const editDraft = ref<EditDraft | null>(null);
const expandedEntryIds = ref(new Set<string>());
const deletedEntryId = ref<string | null>(null);
let undoTimer: ReturnType<typeof setTimeout> | null = null;

const currentWeek = computed(() =>
  getWeekInfo(today, preferences.value.weekStartDay, timeZone),
);
const selectedIsFuture = computed(() =>
  isFutureWeek(selectedWeek.value.startDate, currentWeek.value.startDate),
);
const selectedIsHistorical = computed(
  () => selectedWeek.value.startDate < currentWeek.value.startDate,
);
const filteredEntries = computed(() =>
  filterWorkEntries(entries.value, filters),
);
const groupedEntries = computed(() =>
  categories.map((item) => ({
    ...item,
    entries: filteredEntries.value.filter(
      (entry) => entry.category === item.value,
    ),
  })),
);
const allProjectTags = computed(() =>
  [...new Set(entries.value.flatMap((entry) => entry.projectTagIds))].sort(
    (a, b) => a.localeCompare(b, "zh-CN"),
  ),
);
const filtersApplied = computed(() => hasActiveFilters(filters));
const draftTags = computed(() => parseProjectTags(projectTagsText.value));
const draftDuplicate = computed(() =>
  hasPotentialDuplicate(entries.value, content.value),
);
const canSubmit = computed(
  () =>
    content.value.trim().length >= 1 &&
    content.value.trim().length <= 2000 &&
    draftTags.value.length <= 5 &&
    appState.value !== "saving",
);
const includedCount = computed(
  () => entries.value.filter((entry) => entry.includeInReport).length,
);
const repositoryLabel = computed(() =>
  context.value?.mode === "sqlite" ? "SQLite 本地保存" : "浏览器内存模式",
);
const reportSourcesChanged = computed(() =>
  persistedReport.value
    ? sourceEntriesChanged(
        persistedReport.value.sources,
        entries.value,
        selectedWeek.value.id,
      )
    : false,
);

onMounted(() => void initialize());
onBeforeUnmount(() => {
  clearUndoTimer();
  if (reportSaveTimer) clearTimeout(reportSaveTimer);
  void saveReportDraft();
});

watch(selectedIsFuture, (future) => {
  if (future) category.value = "next_plan";
});

async function initialize(): Promise<void> {
  appState.value = "loading";
  errorMessage.value = "";
  try {
    context.value = await createRepository();
    reportApplication.value = new WeeklyReportApplication(
      context.value.repository,
      context.value.reportRepository,
    );
    await Promise.all([refresh(), loadReport()]);
    if (context.value.mode === "sqlite") {
      await runNativeVerification(
        context.value.repository,
        context.value.schemaVersion,
      );
    }
    appState.value = "ready";
  } catch (error) {
    fail(error, "本地数据加载失败，请重试");
  }
}

async function loadReport(): Promise<void> {
  const aggregate = await reportApplication.value?.load(selectedWeek.value.id);
  persistedReport.value = aggregate ?? null;
  reportDraft.value = aggregate ? ensureEditorSections(aggregate) : null;
  reportSaveState.value = aggregate ? "saved" : "idle";
}

async function refresh(): Promise<void> {
  if (!context.value) return;
  entries.value = await context.value.repository.listByWeek(
    selectedWeek.value.id,
  );
}

async function shiftSelectedWeek(amount: number): Promise<void> {
  selectedWeek.value = shiftWeek(selectedWeek.value, amount);
  recordDate.value = dateForSelectedWeek(selectedWeek.value);
  editingId.value = null;
  editDraft.value = null;
  await runAction(async () => {
    await refresh();
    await loadReport();
  }, "切换周失败");
}

async function goToCurrentWeek(): Promise<void> {
  selectedWeek.value = currentWeek.value;
  recordDate.value = today;
  editingId.value = null;
  editDraft.value = null;
  await runAction(async () => {
    await refresh();
    await loadReport();
  }, "返回本周失败");
}

async function generateReport(): Promise<void> {
  if (!reportApplication.value || selectedIsFuture.value) return;
  reportBusy.value = true;
  try {
    const generated = await reportApplication.value.generate(
      selectedWeek.value,
      getIdentity("weekly-device-id"),
    );
    persistedReport.value = generated;
    reportDraft.value = ensureEditorSections(generated);
    reportSaveState.value = "saved";
    compactPane.value = "report";
    feedback.value = "本周周报已生成";
    await nextTick();
    document
      .getElementById("weekly-report-pane")
      ?.focus({ preventScroll: false });
    document
      .getElementById("weekly-report-pane")
      ?.scrollIntoView({ block: "start" });
  } catch (error) {
    feedback.value = errorText(error, "周报生成失败，请重试");
  } finally {
    reportBusy.value = false;
  }
}

function scheduleReportSave(): void {
  reportEditToken += 1;
  reportSaveState.value = "saving";
  if (reportSaveTimer) clearTimeout(reportSaveTimer);
  reportSaveTimer = setTimeout(() => void saveReportDraft(), 650);
}

async function saveReportDraft(): Promise<void> {
  if (!reportDraft.value || !persistedReport.value || !reportApplication.value)
    return;
  if (reportSaveInFlight) {
    await new Promise<void>((resolve) => reportSaveWaiters.push(resolve));
    if (reportSaveState.value === "saving") await saveReportDraft();
    return;
  }
  if (reportSaveTimer) clearTimeout(reportSaveTimer);
  reportSaveTimer = null;
  const token = reportEditToken;
  const expectedVersion = persistedReport.value.report.version;
  reportSaveInFlight = true;
  reportSaveState.value = "saving";
  try {
    const draft = cloneReportAggregate(reportDraft.value);
    const saved = await reportApplication.value.saveDraft(
      draft,
      expectedVersion,
    );
    persistedReport.value = saved;
    if (token === reportEditToken) {
      reportDraft.value = ensureEditorSections(saved);
      reportSaveState.value = "saved";
    } else {
      reportSaveTimer = setTimeout(() => void saveReportDraft(), 0);
    }
  } catch (error) {
    reportSaveState.value = "error";
    errorMessage.value = errorText(error, "周报保存失败，请重试");
  } finally {
    reportSaveInFlight = false;
    for (const resolve of reportSaveWaiters.splice(0)) resolve();
  }
}

function cloneReportAggregate(
  aggregate: WeeklyReportAggregate,
): WeeklyReportAggregate {
  return {
    report: { ...aggregate.report },
    sections: aggregate.sections.map((section) => ({ ...section })),
    sources: aggregate.sources.map((source) => ({ ...source })),
  };
}

async function incrementReport(): Promise<void> {
  if (!reportApplication.value) return;
  await saveReportDraft();
  reportBusy.value = true;
  try {
    const result = await reportApplication.value.increment(selectedWeek.value);
    persistedReport.value = result.aggregate;
    reportDraft.value = ensureEditorSections(result.aggregate);
    reportSaveState.value = "saved";
    feedback.value = result.changed
      ? "新增记录已补充到周报"
      : "没有需要补充的新记录";
  } catch (error) {
    feedback.value = errorText(error, "增量补充失败，请重试");
  } finally {
    reportBusy.value = false;
  }
}

async function regenerateReport(): Promise<void> {
  if (!reportApplication.value) return;
  await saveReportDraft();
  reportBusy.value = true;
  try {
    const regenerated = await reportApplication.value.regenerate(
      selectedWeek.value,
      getIdentity("weekly-device-id"),
    );
    persistedReport.value = regenerated;
    reportDraft.value = ensureEditorSections(regenerated);
    reportSaveState.value = "saved";
    feedback.value = "周报已重新生成，原内容已保存为快照";
  } catch (error) {
    feedback.value = errorText(error, "重新生成失败，原周报已保留");
  } finally {
    reportBusy.value = false;
  }
}

async function copyReport(
  format: "plain" | "markdown" | "rich",
): Promise<void> {
  if (!(await ensureReportSaved())) return;
  const aggregate = persistedReport.value!;
  try {
    if (
      format === "rich" &&
      typeof ClipboardItem !== "undefined" &&
      navigator.clipboard?.write
    ) {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([weeklyReportToHtml(aggregate)], {
            type: "text/html",
          }),
          "text/plain": new Blob([weeklyReportToPlainText(aggregate)], {
            type: "text/plain",
          }),
        }),
      ]);
    } else {
      const text =
        format === "markdown"
          ? weeklyReportToMarkdown(aggregate)
          : weeklyReportToPlainText(aggregate);
      await navigator.clipboard.writeText(text);
    }
    feedback.value = "周报已复制到剪贴板";
  } catch {
    feedback.value = "复制失败，请检查系统剪贴板权限后重试";
  }
}

async function exportReport(format: "md" | "txt"): Promise<void> {
  if (!(await ensureReportSaved())) return;
  const aggregate = persistedReport.value!;
  const content =
    format === "md"
      ? weeklyReportToMarkdown(aggregate)
      : weeklyReportToPlainText(aggregate);
  const fileName = weeklyReportFileName(aggregate, format);
  try {
    if (context.value?.mode === "sqlite") {
      const [{ save }, { writeTextFile }] = await Promise.all([
        import("@tauri-apps/plugin-dialog"),
        import("@tauri-apps/plugin-fs"),
      ]);
      const path = await save({
        defaultPath: fileName,
        filters: [
          {
            name: format === "md" ? "Markdown" : "纯文本",
            extensions: [format],
          },
        ],
      });
      if (!path) return;
      await writeTextFile(path, content);
      feedback.value = `周报已导出为 ${format.toUpperCase()}`;
      return;
    }
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    anchor.click();
    URL.revokeObjectURL(url);
    feedback.value = `周报已导出为 ${format.toUpperCase()}`;
  } catch {
    feedback.value = "周报导出失败，请重试";
  }
}

async function ensureReportSaved(): Promise<boolean> {
  await saveReportDraft();
  return reportSaveState.value !== "error" && Boolean(persistedReport.value);
}

function ensureEditorSections(
  aggregate: WeeklyReportAggregate,
): WeeklyReportAggregate {
  const copy = structuredClone(aggregate);
  const now = new Date().toISOString();
  for (const [sortOrder, sectionType] of reportSectionOrder.entries()) {
    if (!copy.sections.some((section) => section.sectionType === sectionType)) {
      copy.sections.push({
        id: crypto.randomUUID(),
        reportId: copy.report.id,
        sectionType,
        title: reportSectionTitles[sectionType],
        content: "",
        sortOrder,
        createdAt: now,
        updatedAt: now,
        version: 0,
        deletedAt: null,
      });
    }
  }
  copy.sections.sort((left, right) => left.sortOrder - right.sortOrder);
  return copy;
}

function focusComposer(): void {
  document.getElementById("quick-entry")?.focus();
}

function dateForSelectedWeek(week: WeekInfo): string {
  return today >= week.startDate && today <= week.endDate
    ? today
    : week.startDate;
}

async function addEntry(): Promise<void> {
  if (!context.value || !canSubmit.value) return;
  composerError.value = "";
  if (draftTags.value.length > 5) {
    composerError.value = "项目标签最多5个";
    return;
  }
  const entryWeek = getWeekInfo(
    recordDate.value,
    preferences.value.weekStartDay,
    timeZone,
  );
  const entryCategory = isFutureWeek(
    entryWeek.startDate,
    currentWeek.value.startDate,
  )
    ? "next_plan"
    : category.value;
  const maxSortOrder = entries.value
    .filter((entry) => entry.category === entryCategory)
    .reduce((maximum, entry) => Math.max(maximum, entry.sortOrder), -1);
  appState.value = "saving";
  try {
    const entry = createWorkEntry({
      content: content.value,
      category: entryCategory,
      recordDate: recordDate.value,
      projectTagIds: draftTags.value,
      includeInReport: includeInReport.value,
      localOwnerId: getIdentity("weekly-owner-id"),
      deviceId: getIdentity("weekly-device-id"),
      weekStartDay: preferences.value.weekStartDay,
      timeZone,
      sortOrder: maxSortOrder + 1,
    });
    await context.value.repository.save(entry);
    content.value = "";
    projectTagsText.value = "";
    await refresh();
    appState.value = "ready";
    feedback.value = "工作记录已保存";
    await nextTick();
    document.getElementById(`entry-${entry.id}`)?.scrollIntoView({
      block: "nearest",
    });
  } catch (error) {
    composerError.value = errorText(error, "记录保存失败，输入内容已保留");
    appState.value = "error";
  }
}

function onComposerKeydown(event: KeyboardEvent): void {
  if (
    isComposing.value ||
    !shouldSubmitEntry({
      key: event.key,
      shiftKey: event.shiftKey,
      isComposing: event.isComposing,
    })
  ) {
    return;
  }
  event.preventDefault();
  void addEntry();
}

async function toggleIncluded(entry: WorkEntry): Promise<void> {
  await persistUpdate(entry, { includeInReport: !entry.includeInReport });
}

function startEditing(entry: WorkEntry): void {
  editingId.value = entry.id;
  editDraft.value = {
    content: entry.content,
    category: entry.category,
    recordDate: entry.recordDate,
    projectTagsText: entry.projectTagIds.join("，"),
    includeInReport: entry.includeInReport,
  };
}

function cancelEditing(): void {
  editingId.value = null;
  editDraft.value = null;
}

async function saveEdit(entry: WorkEntry): Promise<void> {
  if (!editDraft.value) return;
  const tags = parseProjectTags(editDraft.value.projectTagsText);
  if (tags.length > 5) {
    feedback.value = "项目标签最多5个";
    return;
  }
  const editWeek = getWeekInfo(
    editDraft.value.recordDate,
    preferences.value.weekStartDay,
    timeZone,
  );
  const nextCategory = isFutureWeek(
    editWeek.startDate,
    currentWeek.value.startDate,
  )
    ? "next_plan"
    : editDraft.value.category;
  const categoryChanged = nextCategory !== entry.category;
  const sortOrder = categoryChanged
    ? entries.value
        .filter((candidate) => candidate.category === nextCategory)
        .reduce(
          (maximum, candidate) => Math.max(maximum, candidate.sortOrder),
          -1,
        ) + 1
    : entry.sortOrder;
  await persistUpdate(entry, {
    content: editDraft.value.content,
    category: nextCategory,
    recordDate: editDraft.value.recordDate,
    projectTagIds: tags,
    includeInReport: editDraft.value.includeInReport,
    sortOrder,
  });
  cancelEditing();
}

async function persistUpdate(
  entry: WorkEntry,
  changes: Parameters<typeof updateWorkEntry>[1],
): Promise<void> {
  if (!context.value) return;
  await runAction(async () => {
    const updated = updateWorkEntry(entry, changes, {
      deviceId: getIdentity("weekly-device-id"),
      weekStartDay: preferences.value.weekStartDay,
      timeZone,
    });
    if (updated !== entry) await context.value?.repository.save(updated);
    await refresh();
    feedback.value = "修改已保存";
  }, "修改保存失败");
}

async function moveEntry(entry: WorkEntry, direction: -1 | 1): Promise<void> {
  if (!context.value) return;
  const peers = entries.value
    .filter((candidate) => candidate.category === entry.category)
    .sort(
      (left, right) =>
        left.sortOrder - right.sortOrder ||
        left.createdAt.localeCompare(right.createdAt),
    );
  const index = peers.findIndex((candidate) => candidate.id === entry.id);
  const target = peers[index + direction];
  if (index < 0 || !target) return;
  await runAction(async () => {
    const deviceId = getIdentity("weekly-device-id");
    const reordered = [...peers];
    reordered.splice(index, 1);
    reordered.splice(index + direction, 0, entry);
    for (const [sortOrder, candidate] of reordered.entries()) {
      const updated = updateWorkEntry(
        candidate,
        { sortOrder },
        { deviceId, weekStartDay: preferences.value.weekStartDay, timeZone },
      );
      if (updated !== candidate) await context.value?.repository.save(updated);
    }
    await refresh();
    feedback.value = "排序已保存";
  }, "排序保存失败");
}

function canMove(entry: WorkEntry, direction: -1 | 1): boolean {
  const peers = entries.value
    .filter((candidate) => candidate.category === entry.category)
    .sort((left, right) => left.sortOrder - right.sortOrder);
  const index = peers.findIndex((candidate) => candidate.id === entry.id);
  return direction < 0 ? index > 0 : index >= 0 && index < peers.length - 1;
}

async function deleteEntry(entry: WorkEntry): Promise<void> {
  if (!context.value) return;
  await runAction(async () => {
    clearUndoTimer();
    await context.value?.repository.softDelete(
      entry.id,
      new Date().toISOString(),
      getIdentity("weekly-device-id"),
    );
    deletedEntryId.value = entry.id;
    await refresh();
    undoTimer = setTimeout(() => {
      deletedEntryId.value = null;
      undoTimer = null;
    }, 5000);
  }, "删除失败");
}

async function undoDelete(): Promise<void> {
  if (!context.value || !deletedEntryId.value) return;
  const id = deletedEntryId.value;
  await runAction(async () => {
    await context.value?.repository.restore(
      id,
      new Date().toISOString(),
      getIdentity("weekly-device-id"),
    );
    clearUndoTimer();
    deletedEntryId.value = null;
    await refresh();
    feedback.value = "已撤销删除";
  }, "撤销删除失败");
}

function clearUndoTimer(): void {
  if (undoTimer) clearTimeout(undoTimer);
  undoTimer = null;
}

async function copyEntry(entry: WorkEntry): Promise<void> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(entry.content);
    } else {
      const textarea = document.createElement("textarea");
      textarea.value = entry.content;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.append(textarea);
      textarea.select();
      const copied = document.execCommand("copy");
      textarea.remove();
      if (!copied) throw new Error("复制命令失败");
    }
    feedback.value = "工作内容已复制";
  } catch {
    feedback.value = "复制失败，请重试";
  }
}

function toggleExpanded(id: string): void {
  const next = new Set(expandedEntryIds.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  expandedEntryIds.value = next;
}

function clearFilters(): void {
  filters.category = "all";
  filters.includedOnly = false;
  filters.projectTag = "";
  filters.keyword = "";
}

function openSettings(): void {
  settingsDraft.value = { ...preferences.value };
  showSettings.value = true;
}

function closeOnboarding(draft: AppPreferences): void {
  preferences.value = draft;
  savePreferences(localStorage, draft);
  showOnboarding.value = false;
}

async function completeOnboarding(draft: AppPreferences): Promise<void> {
  await applyPreferences(draft);
  showOnboarding.value = false;
}

async function saveSettings(): Promise<void> {
  await applyPreferences(settingsDraft.value);
  showSettings.value = false;
  feedback.value = "设置已保存";
}

async function applyPreferences(draft: AppPreferences): Promise<void> {
  const oldWeekStartDay = preferences.value.weekStartDay;
  preferences.value = { ...draft };
  savePreferences(localStorage, preferences.value);
  if (!context.value || oldWeekStartDay === draft.weekStartDay) {
    selectedWeek.value = getWeekInfo(
      selectedWeek.value.startDate,
      draft.weekStartDay,
      timeZone,
    );
    await refresh();
    await loadReport();
    return;
  }
  await runAction(async () => {
    const allEntries = await context.value?.repository.listAll();
    for (const entry of allEntries ?? []) {
      const updated = updateWorkEntry(
        entry,
        {},
        {
          deviceId: getIdentity("weekly-device-id"),
          weekStartDay: draft.weekStartDay,
          timeZone,
        },
      );
      if (updated !== entry) await context.value?.repository.save(updated);
    }
    selectedWeek.value = getWeekInfo(
      selectedWeek.value.startDate,
      draft.weekStartDay,
      timeZone,
    );
    recordDate.value = dateForSelectedWeek(selectedWeek.value);
    await refresh();
    await loadReport();
  }, "周起始日更新失败");
}

async function runAction(
  action: () => Promise<void>,
  fallbackMessage: string,
): Promise<void> {
  appState.value = "saving";
  errorMessage.value = "";
  try {
    await action();
    appState.value = "ready";
  } catch (error) {
    fail(error, fallbackMessage);
  }
}

function fail(error: unknown, fallback: string): void {
  appState.value = "error";
  errorMessage.value = errorText(error, fallback);
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function getIdentity(key: string): string {
  const existing = localStorage.getItem(key);
  if (existing) return existing;
  const value = crypto.randomUUID();
  localStorage.setItem(key, value);
  return value;
}

function categoryLabel(value: WorkEntryCategory): string {
  return categories.find((item) => item.value === value)?.label ?? value;
}
</script>

<template>
  <div class="app-shell">
    <header class="titlebar">
      <div class="brand-mark" aria-hidden="true">周</div>
      <div class="brand-title">
        <strong>周简</strong><span>本周工作台</span>
      </div>
      <div class="storage-state" :class="appState" role="status">
        <LoaderCircle
          v-if="appState === 'loading' || appState === 'saving'"
          :size="14"
          class="spin"
          aria-hidden="true"
        />
        <CircleAlert
          v-else-if="appState === 'error'"
          :size="14"
          aria-hidden="true"
        />
        <Check v-else :size="14" aria-hidden="true" />
        {{
          appState === "loading"
            ? "正在加载"
            : appState === "saving"
              ? "正在保存"
              : appState === "error"
                ? "保存失败"
                : "本地已保存"
        }}
      </div>
      <button
        class="icon-button"
        type="button"
        title="设置"
        aria-label="打开设置"
        @click="openSettings"
      >
        <Settings :size="18" aria-hidden="true" />
      </button>
    </header>

    <div class="app-layout">
      <aside class="sidebar" aria-label="主导航">
        <nav>
          <button
            class="nav-item active"
            type="button"
            @click="goToCurrentWeek"
          >
            <CalendarDays :size="18" /><span>本周</span>
          </button>
          <button class="nav-item" type="button" @click="focusComposer">
            <ListTodo :size="18" /><span>工作记录</span>
          </button>
          <button class="nav-item" type="button" @click="openSettings">
            <Settings :size="18" /><span>设置</span>
          </button>
        </nav>
        <button
          v-if="!preferences.onboardingCompleted"
          class="resume-onboarding"
          type="button"
          @click="showOnboarding = true"
        >
          继续首次设置
        </button>
        <div class="local-mode">
          <Database :size="16" aria-hidden="true" />
          <span
            ><strong>本地保存</strong><small>{{ repositoryLabel }}</small></span
          >
        </div>
      </aside>

      <main class="main-workspace">
        <section class="week-header">
          <div class="week-navigation">
            <button
              class="icon-button"
              type="button"
              title="上一周"
              aria-label="切换到上一周"
              @click="shiftSelectedWeek(-1)"
            >
              <ChevronLeft :size="18" />
            </button>
            <div>
              <div class="week-title">
                {{ selectedWeek.weekYear }}年第{{ selectedWeek.weekNumber }}周
                <span v-if="selectedIsFuture" class="week-status future"
                  >未来周</span
                >
                <span v-else-if="selectedIsHistorical" class="week-status"
                  >历史周</span
                >
                <span v-else class="week-status current">本周</span>
              </div>
              <p>
                {{
                  formatDateRange(selectedWeek.startDate, selectedWeek.endDate)
                }}
              </p>
            </div>
            <button
              class="icon-button"
              type="button"
              title="下一周"
              aria-label="切换到下一周"
              @click="shiftSelectedWeek(1)"
            >
              <ChevronRight :size="18" />
            </button>
          </div>
          <div class="week-summary">
            <span>{{ entries.length }} 条记录</span>
            <span>{{ includedCount }} 条纳入周报</span>
          </div>
        </section>

        <p v-if="errorMessage" class="global-error" role="alert">
          <CircleAlert :size="16" />{{ errorMessage }}
          <button type="button" @click="initialize">重新加载</button>
        </p>

        <div class="compact-pane-switch" role="tablist" aria-label="工作台视图">
          <button
            type="button"
            role="tab"
            :aria-selected="compactPane === 'records'"
            :class="{ active: compactPane === 'records' }"
            @click="compactPane = 'records'"
          >
            工作记录
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="compactPane === 'report'"
            :class="{ active: compactPane === 'report' }"
            @click="compactPane = 'report'"
          >
            周报
          </button>
        </div>

        <div class="workbench-grid" :data-compact-pane="compactPane">
          <section class="records-pane" aria-labelledby="records-heading">
            <div class="pane-heading">
              <div>
                <p class="eyebrow">工作记录</p>
                <h1 id="records-heading">整理这一周的进展</h1>
              </div>
              <span
                >共 {{ entries.length }} 条 · {{ includedCount }} 条纳入</span
              >
            </div>

            <form class="composer" @submit.prevent="addEntry">
              <label class="sr-only" for="quick-entry">工作内容</label>
              <textarea
                id="quick-entry"
                v-model="content"
                rows="3"
                maxlength="2000"
                :placeholder="
                  selectedIsFuture
                    ? '记录一项下周计划…'
                    : '记录一件本周完成或推进的工作…'
                "
                @compositionstart="isComposing = true"
                @compositionend="isComposing = false"
                @keydown="onComposerKeydown"
              ></textarea>

              <div v-if="composerExpanded" class="composer-details">
                <label>
                  <span>记录日期</span>
                  <input v-model="recordDate" type="date" />
                </label>
                <label class="tag-input">
                  <span>项目标签</span>
                  <input
                    v-model="projectTagsText"
                    type="text"
                    placeholder="用逗号分隔，最多5个"
                  />
                </label>
                <label class="toggle-row">
                  <input v-model="includeInReport" type="checkbox" />
                  <span>纳入周报</span>
                </label>
              </div>

              <div class="composer-actions">
                <select
                  v-model="category"
                  aria-label="工作分类"
                  :disabled="selectedIsFuture"
                  :title="
                    selectedIsFuture
                      ? '未来周只允许添加下周计划'
                      : '选择工作分类'
                  "
                >
                  <option
                    v-for="item in categories"
                    :key="item.value"
                    :value="item.value"
                  >
                    {{ item.label }}
                  </option>
                </select>
                <button
                  class="details-button"
                  type="button"
                  :aria-expanded="composerExpanded"
                  @click="composerExpanded = !composerExpanded"
                >
                  <SlidersHorizontal :size="15" />
                  {{ composerExpanded ? "收起" : "更多" }}
                </button>
                <span class="character-count"
                  >{{ content.trim().length }}/2000</span
                >
                <button
                  class="primary-button"
                  type="submit"
                  :disabled="!canSubmit"
                >
                  <LoaderCircle
                    v-if="appState === 'saving'"
                    :size="16"
                    class="spin"
                  />
                  <Plus v-else :size="16" />添加
                </button>
              </div>
              <p v-if="selectedIsFuture" class="inline-note">
                <Info :size="14" />未来周只允许添加“下周计划”。
              </p>
              <p v-else-if="draftDuplicate" class="duplicate-note">
                <Info :size="14" />可能与本周已有记录重复，仍可继续保存。
              </p>
              <p v-if="composerError" class="field-error" role="alert">
                {{ composerError }}
              </p>
            </form>

            <section class="filters" aria-label="工作记录筛选">
              <div class="filter-row">
                <select v-model="filters.category" aria-label="按分类筛选">
                  <option value="all">全部分类</option>
                  <option
                    v-for="item in categories"
                    :key="item.value"
                    :value="item.value"
                  >
                    {{ item.label }}
                  </option>
                </select>
                <label class="search-field">
                  <Search :size="15" aria-hidden="true" />
                  <input
                    v-model="filters.keyword"
                    type="search"
                    placeholder="搜索记录"
                  />
                </label>
                <select
                  v-model="filters.projectTag"
                  aria-label="按项目标签筛选"
                >
                  <option value="">全部标签</option>
                  <option
                    v-for="projectTag in allProjectTags"
                    :key="projectTag"
                    :value="projectTag"
                  >
                    {{ projectTag }}
                  </option>
                </select>
              </div>
              <div class="filter-options">
                <label
                  ><input
                    v-model="filters.includedOnly"
                    type="checkbox"
                  />仅显示纳入周报</label
                >
                <button
                  v-if="filtersApplied"
                  type="button"
                  @click="clearFilters"
                >
                  <FilterX :size="14" />清除筛选
                </button>
              </div>
            </section>

            <div v-if="appState === 'loading'" class="empty-state">
              <LoaderCircle :size="22" class="spin" />
              <strong>正在加载本地记录</strong>
            </div>
            <div v-else-if="!entries.length" class="empty-state">
              <Clipboard :size="24" />
              <strong>{{
                selectedIsHistorical ? "这一历史周没有记录" : "这一周还没有记录"
              }}</strong>
              <span v-if="!selectedIsHistorical"
                >先写下第一件完成或推进的工作吧。</span
              >
            </div>
            <div v-else-if="!filteredEntries.length" class="empty-state">
              <Search :size="24" />
              <strong>没有符合当前筛选条件的记录</strong>
              <button type="button" @click="clearFilters">清除筛选</button>
            </div>

            <div v-else class="entry-groups">
              <section
                v-for="group in groupedEntries"
                v-show="group.entries.length"
                :key="group.value"
                class="entry-group"
              >
                <header>
                  <span class="category-indicator" :class="group.value"></span>
                  <h2>{{ group.label }}</h2>
                  <span>{{ group.entries.length }}</span>
                </header>
                <article
                  v-for="entry in group.entries"
                  :id="`entry-${entry.id}`"
                  :key="entry.id"
                  class="entry-item"
                  :class="{ editing: editingId === entry.id }"
                >
                  <template v-if="editingId === entry.id && editDraft">
                    <div class="edit-form">
                      <textarea
                        v-model="editDraft.content"
                        rows="4"
                        maxlength="2000"
                      ></textarea>
                      <div class="edit-grid">
                        <select
                          v-model="editDraft.category"
                          aria-label="修改分类"
                        >
                          <option
                            v-for="item in categories"
                            :key="item.value"
                            :value="item.value"
                            :disabled="
                              selectedIsFuture && item.value !== 'next_plan'
                            "
                          >
                            {{ item.label }}
                          </option>
                        </select>
                        <input
                          v-model="editDraft.recordDate"
                          type="date"
                          aria-label="修改日期"
                        />
                        <input
                          v-model="editDraft.projectTagsText"
                          type="text"
                          aria-label="修改项目标签"
                          placeholder="项目标签"
                        />
                        <label>
                          <input
                            v-model="editDraft.includeInReport"
                            type="checkbox"
                          />纳入周报
                        </label>
                      </div>
                      <div class="edit-actions">
                        <button type="button" @click="cancelEditing">
                          取消
                        </button>
                        <button type="button" @click="saveEdit(entry)">
                          保存修改
                        </button>
                      </div>
                    </div>
                  </template>
                  <template v-else>
                    <label class="include-check" title="纳入周报">
                      <input
                        type="checkbox"
                        :checked="entry.includeInReport"
                        :aria-label="`${entry.includeInReport ? '排除' : '纳入'}周报`"
                        @change="toggleIncluded(entry)"
                      />
                    </label>
                    <div class="entry-body">
                      <p
                        :class="{
                          clamped:
                            entry.content.length > 160 &&
                            !expandedEntryIds.has(entry.id),
                        }"
                      >
                        {{ entry.content }}
                      </p>
                      <button
                        v-if="entry.content.length > 160"
                        class="expand-button"
                        type="button"
                        @click="toggleExpanded(entry.id)"
                      >
                        <ChevronUp
                          v-if="expandedEntryIds.has(entry.id)"
                          :size="14"
                        />
                        <ChevronDown v-else :size="14" />
                        {{ expandedEntryIds.has(entry.id) ? "收起" : "展开" }}
                      </button>
                      <div class="entry-meta">
                        <span
                          v-for="projectTag in entry.projectTagIds"
                          :key="projectTag"
                          class="tag-chip"
                        >
                          <Tag :size="12" />{{ projectTag }}
                        </span>
                        <time :datetime="entry.recordDate">{{
                          entry.recordDate
                        }}</time>
                        <span>手动记录</span>
                        <span
                          v-if="
                            persistedReport?.sources.some(
                              (source) => source.workEntryId === entry.id,
                            )
                          "
                          class="referenced-badge"
                          >已引用</span
                        >
                        <span
                          v-if="
                            hasPotentialDuplicate(
                              entries,
                              entry.content,
                              entry.id,
                            )
                          "
                          class="duplicate-badge"
                        >
                          可能重复
                        </span>
                      </div>
                    </div>
                    <div class="entry-actions">
                      <button
                        class="icon-button compact"
                        type="button"
                        title="上移"
                        aria-label="在当前分类中上移"
                        :disabled="!canMove(entry, -1)"
                        @click="moveEntry(entry, -1)"
                      >
                        <ArrowUp :size="15" />
                      </button>
                      <button
                        class="icon-button compact"
                        type="button"
                        title="下移"
                        aria-label="在当前分类中下移"
                        :disabled="!canMove(entry, 1)"
                        @click="moveEntry(entry, 1)"
                      >
                        <ArrowDown :size="15" />
                      </button>
                      <details class="entry-menu">
                        <summary
                          class="icon-button compact"
                          title="更多操作"
                          aria-label="更多操作"
                        >
                          <MoreHorizontal :size="17" />
                        </summary>
                        <div class="menu-popover">
                          <button type="button" @click="startEditing(entry)">
                            <Pencil :size="15" />编辑
                          </button>
                          <button type="button" @click="copyEntry(entry)">
                            <Copy :size="15" />复制
                          </button>
                          <button
                            class="danger"
                            type="button"
                            @click="deleteEntry(entry)"
                          >
                            <Trash2 :size="15" />软删除
                          </button>
                        </div>
                      </details>
                    </div>
                  </template>
                </article>
              </section>
            </div>
          </section>

          <WeeklyReportPane
            v-model="reportDraft"
            :included-count="includedCount"
            :total-count="entries.length"
            :save-state="reportSaveState"
            :source-changed="reportSourcesChanged"
            :busy="reportBusy"
            :can-generate="!selectedIsFuture && includedCount > 0"
            @generate="generateReport"
            @edit="scheduleReportSave"
            @increment="incrementReport"
            @regenerate="regenerateReport"
            @retry="saveReportDraft"
            @copy="copyReport"
            @export="exportReport"
          />
        </div>
      </main>
    </div>

    <div v-if="deletedEntryId" class="undo-toast" role="status">
      <span>记录已删除</span>
      <button type="button" @click="undoDelete">
        <RotateCcw :size="15" />撤销
      </button>
      <span class="undo-progress"></span>
    </div>
    <div v-else-if="feedback" class="feedback-toast" role="status">
      <Check :size="15" />{{ feedback }}
      <button type="button" aria-label="关闭提示" @click="feedback = ''">
        <X :size="14" />
      </button>
    </div>

    <OnboardingDialog
      v-if="showOnboarding"
      :preferences="preferences"
      @close="closeOnboarding"
      @complete="completeOnboarding"
    />

    <div v-if="showSettings" class="dialog-backdrop" role="presentation">
      <section
        class="settings-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
      >
        <header>
          <div>
            <p class="eyebrow">本机偏好</p>
            <h2 id="settings-title">设置</h2>
          </div>
          <button
            class="icon-button"
            type="button"
            title="关闭"
            aria-label="关闭设置"
            @click="showSettings = false"
          >
            <X :size="18" />
          </button>
        </header>
        <div class="settings-section">
          <h3>自然周</h3>
          <label class="setting-row">
            <span
              ><strong>周起始日</strong
              ><small>修改后会重新计算现有记录的周归属</small></span
            >
            <select v-model="settingsDraft.weekStartDay">
              <option :value="1">周一</option>
              <option :value="7">周日</option>
            </select>
          </label>
          <label class="setting-row">
            <span
              ><strong>默认模板</strong><small>用于后续创建周报</small></span
            >
            <select v-model="settingsDraft.defaultTemplate">
              <option value="standard">标准周报</option>
              <option value="concise">简洁周报</option>
            </select>
          </label>
          <label class="setting-row">
            <span
              ><strong>表达风格</strong><small>用于后续整理周报</small></span
            >
            <select v-model="settingsDraft.expressionStyle">
              <option value="professional">专业简洁</option>
              <option value="results">成果导向</option>
              <option value="natural">自然叙述</option>
            </select>
          </label>
        </div>
        <div class="settings-section">
          <h3>隐私</h3>
          <label class="setting-row">
            <span
              ><strong>匿名使用统计</strong
              ><small>默认关闭，不发送正文、凭据和文件路径</small></span
            >
            <input
              v-model="settingsDraft.anonymousTelemetryEnabled"
              type="checkbox"
            />
          </label>
        </div>
        <footer>
          <button
            class="secondary-button"
            type="button"
            @click="showSettings = false"
          >
            取消
          </button>
          <button class="primary-button" type="button" @click="saveSettings">
            保存设置
          </button>
        </footer>
      </section>
    </div>
  </div>
</template>

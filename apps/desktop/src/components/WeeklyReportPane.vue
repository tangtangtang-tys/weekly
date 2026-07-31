<script setup lang="ts">
import { ref } from "vue";
import {
  Check,
  ChevronDown,
  ClipboardCopy,
  Download,
  FileText,
  LoaderCircle,
  RefreshCw,
  RotateCcw,
  TriangleAlert,
  X,
} from "lucide-vue-next";
import type { WeeklyReportAggregate } from "@weekly/domain";

defineProps<{
  includedCount: number;
  totalCount: number;
  saveState: "idle" | "saving" | "saved" | "error";
  sourceChanged: boolean;
  busy: boolean;
  canGenerate: boolean;
}>();
const model = defineModel<WeeklyReportAggregate | null>({ required: true });
const emit = defineEmits<{
  generate: [];
  edit: [];
  increment: [];
  regenerate: [];
  retry: [];
  copy: [format: "plain" | "markdown" | "rich"];
  export: [format: "md" | "txt"];
}>();
const showRegenerateConfirm = ref(false);

function confirmRegenerate(): void {
  showRegenerateConfirm.value = false;
  emit("regenerate");
}

function closeActionMenu(event: Event): void {
  const trigger = event.currentTarget as HTMLElement | null;
  trigger?.closest("details")?.removeAttribute("open");
}

function requestRegenerate(event: Event): void {
  closeActionMenu(event);
  showRegenerateConfirm.value = true;
}
</script>

<template>
  <aside
    id="weekly-report-pane"
    class="report-pane"
    aria-labelledby="report-heading"
    tabindex="-1"
  >
    <div v-if="!model" class="report-empty-state">
      <div class="report-empty-icon"><FileText :size="26" /></div>
      <p class="eyebrow">本周周报</p>
      <h2 id="report-heading">本周周报尚未生成</h2>
      <p>已选择 {{ includedCount }} 条需要纳入周报的工作记录。</p>
      <button
        class="primary-button"
        type="button"
        :disabled="!canGenerate || busy"
        @click="emit('generate')"
      >
        <LoaderCircle v-if="busy" :size="16" class="spin" />
        <FileText v-else :size="16" />
        生成本周周报
      </button>
      <p v-if="totalCount > 0 && includedCount === 0" class="inline-note">
        请先勾选需要纳入周报的工作记录。
      </p>
    </div>

    <div v-else class="report-editor-shell">
      <header class="report-toolbar">
        <div class="report-heading-block">
          <input
            v-model="model.report.title"
            class="report-title-input"
            aria-label="周报标题"
            maxlength="120"
            @input="emit('edit')"
          />
          <span
            >{{ model.report.weekStart }} ～ {{ model.report.weekEnd }}</span
          >
        </div>
        <div class="report-toolbar-actions">
          <button
            v-if="saveState === 'error'"
            class="save-indicator error"
            type="button"
            @click="emit('retry')"
          >
            <TriangleAlert :size="14" />保存失败，请重试
          </button>
          <span v-else class="save-indicator" :class="saveState" role="status">
            <LoaderCircle
              v-if="saveState === 'saving'"
              :size="14"
              class="spin"
            />
            <Check v-else :size="14" />
            {{ saveState === "saving" ? "保存中…" : "已保存" }}
          </span>
          <details class="report-action-menu" name="report-actions">
            <summary class="secondary-button">
              <RefreshCw :size="15" />更新周报<ChevronDown :size="14" />
            </summary>
            <div class="menu-popover align-right">
              <button
                type="button"
                @click="
                  closeActionMenu($event);
                  emit('increment');
                "
              >
                增量补充
              </button>
              <button class="danger" type="button" @click="requestRegenerate">
                重新生成
              </button>
            </div>
          </details>
          <details class="report-action-menu" name="report-actions">
            <summary class="secondary-button">
              <ClipboardCopy :size="15" />复制<ChevronDown :size="14" />
            </summary>
            <div class="menu-popover align-right">
              <button
                type="button"
                @click="
                  closeActionMenu($event);
                  emit('copy', 'plain');
                "
              >
                复制纯文本
              </button>
              <button
                type="button"
                @click="
                  closeActionMenu($event);
                  emit('copy', 'markdown');
                "
              >
                复制 Markdown
              </button>
              <button
                type="button"
                @click="
                  closeActionMenu($event);
                  emit('copy', 'rich');
                "
              >
                复制富文本
              </button>
            </div>
          </details>
          <details class="report-action-menu" name="report-actions">
            <summary class="icon-button" title="导出" aria-label="导出周报">
              <Download :size="17" />
            </summary>
            <div class="menu-popover align-right">
              <button
                type="button"
                @click="
                  closeActionMenu($event);
                  emit('export', 'md');
                "
              >
                导出 Markdown
              </button>
              <button
                type="button"
                @click="
                  closeActionMenu($event);
                  emit('export', 'txt');
                "
              >
                导出 TXT
              </button>
            </div>
          </details>
        </div>
      </header>

      <div v-if="sourceChanged" class="source-change-note">
        <RefreshCw :size="15" />
        <span>工作记录已更新，可增量补充周报。</span>
        <button type="button" @click="emit('increment')">增量补充</button>
      </div>

      <div class="report-editor-body">
        <section
          v-for="section in model.sections"
          :key="section.id"
          class="report-section-editor"
        >
          <label :for="`report-section-${section.id}`">{{
            section.title
          }}</label>
          <textarea
            :id="`report-section-${section.id}`"
            v-model="section.content"
            rows="7"
            :aria-label="`${section.title}内容`"
            placeholder="可输入基础 Markdown 内容"
            @input="emit('edit')"
          ></textarea>
        </section>
      </div>
    </div>

    <div
      v-if="showRegenerateConfirm"
      class="dialog-backdrop report-confirm-backdrop"
    >
      <section
        class="confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="regenerate-title"
      >
        <header>
          <div>
            <p class="eyebrow">危险操作</p>
            <h2 id="regenerate-title">重新生成当前周报？</h2>
          </div>
          <button
            class="icon-button"
            type="button"
            aria-label="关闭"
            @click="showRegenerateConfirm = false"
          >
            <X :size="18" />
          </button>
        </header>
        <p>当前编辑内容会先保存为快照，再按现在勾选的工作记录重新生成。</p>
        <footer>
          <button
            class="secondary-button"
            type="button"
            @click="showRegenerateConfirm = false"
          >
            取消
          </button>
          <button
            class="danger-button"
            type="button"
            @click="confirmRegenerate"
          >
            <RotateCcw :size="15" />确认重新生成
          </button>
        </footer>
      </section>
    </div>
  </aside>
</template>

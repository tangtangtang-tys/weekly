<script setup lang="ts">
import { reactive } from "vue";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  HardDrive,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-vue-next";
import type { AppPreferences } from "../preferences";

const props = defineProps<{ preferences: AppPreferences }>();
const emit = defineEmits<{
  close: [preferences: AppPreferences];
  complete: [preferences: AppPreferences];
}>();

const draft = reactive<AppPreferences>({ ...props.preferences });

function persistAndClose(): void {
  emit("close", { ...draft });
}

function next(): void {
  if (draft.onboardingStep < 3) {
    draft.onboardingStep = (draft.onboardingStep + 1) as 2 | 3;
  }
}

function previous(): void {
  if (draft.onboardingStep > 1) {
    draft.onboardingStep = (draft.onboardingStep - 1) as 1 | 2;
  }
}

function complete(): void {
  emit("complete", {
    ...draft,
    onboardingStep: 3,
    onboardingCompleted: true,
    aiSetupSkipped: true,
  });
}
</script>

<template>
  <div class="dialog-backdrop" role="presentation">
    <section
      class="onboarding-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      <button
        class="icon-button onboarding-close"
        type="button"
        title="稍后继续"
        aria-label="关闭引导，稍后继续"
        @click="persistAndClose"
      >
        <X :size="18" aria-hidden="true" />
      </button>

      <div class="onboarding-progress" aria-label="引导进度">
        <span
          v-for="step in 3"
          :key="step"
          :class="{ active: step <= draft.onboardingStep }"
        ></span>
      </div>

      <template v-if="draft.onboardingStep === 1">
        <div class="onboarding-icon"><HardDrive :size="24" /></div>
        <p class="eyebrow">欢迎使用周简</p>
        <h1 id="onboarding-title">把一周的工作，留在自己的电脑里</h1>
        <p class="onboarding-copy">
          随手记录进展，周简会按自然周整理。工作正文保存在本机，无需登录即可使用。
        </p>
        <ul class="assurance-list">
          <li><Check :size="16" />记录自动归入对应自然周</li>
          <li><ShieldCheck :size="16" />本地优先，不强制登录</li>
          <li><HardDrive :size="16" />桌面端使用 SQLite 持久保存</li>
        </ul>
      </template>

      <template v-else-if="draft.onboardingStep === 2">
        <p class="eyebrow">使用偏好</p>
        <h1 id="onboarding-title">先确定你的周报习惯</h1>
        <div class="onboarding-fields">
          <fieldset>
            <legend>一周从哪天开始</legend>
            <label class="choice-row">
              <input v-model="draft.weekStartDay" type="radio" :value="1" />
              <span
                ><strong>周一</strong><small>适合大多数工作安排</small></span
              >
            </label>
            <label class="choice-row">
              <input v-model="draft.weekStartDay" type="radio" :value="7" />
              <span
                ><strong>周日</strong><small>周日作为每周第一天</small></span
              >
            </label>
          </fieldset>
          <label>
            <span>默认模板</span>
            <select v-model="draft.defaultTemplate">
              <option value="standard">标准周报</option>
              <option value="concise">简洁周报</option>
            </select>
          </label>
          <label>
            <span>表达风格</span>
            <select v-model="draft.expressionStyle">
              <option value="professional">专业简洁</option>
              <option value="results">成果导向</option>
              <option value="natural">自然叙述</option>
            </select>
          </label>
        </div>
      </template>

      <template v-else>
        <div class="onboarding-icon"><Sparkles :size="24" /></div>
        <p class="eyebrow">AI 与隐私</p>
        <h1 id="onboarding-title">AI 配置可以稍后再做</h1>
        <p class="onboarding-copy">
          当前记录功能不依赖 AI。需要生成周报时，再由你主动配置服务和安全凭据。
        </p>
        <label class="telemetry-choice">
          <input v-model="draft.anonymousTelemetryEnabled" type="checkbox" />
          <span>
            <strong>允许发送匿名使用统计</strong>
            <small>默认关闭，不包含工作正文、凭据或本地文件路径。</small>
          </span>
        </label>
      </template>

      <footer class="onboarding-actions">
        <button
          v-if="draft.onboardingStep > 1"
          class="secondary-button"
          type="button"
          @click="previous"
        >
          <ArrowLeft :size="16" />上一步
        </button>
        <span v-else></span>
        <button
          v-if="draft.onboardingStep < 3"
          class="primary-button"
          type="button"
          @click="next"
        >
          下一步<ArrowRight :size="16" />
        </button>
        <button v-else class="primary-button" type="button" @click="complete">
          进入本周工作台<ArrowRight :size="16" />
        </button>
      </footer>
    </section>
  </div>
</template>

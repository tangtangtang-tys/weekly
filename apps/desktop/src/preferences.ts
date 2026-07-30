import type { WeekStartDay } from "@weekly/domain";

export type DefaultTemplate = "standard" | "concise";
export type ExpressionStyle = "professional" | "results" | "natural";

export interface AppPreferences {
  onboardingCompleted: boolean;
  onboardingStep: 1 | 2 | 3;
  weekStartDay: WeekStartDay;
  defaultTemplate: DefaultTemplate;
  expressionStyle: ExpressionStyle;
  aiSetupSkipped: boolean;
  anonymousTelemetryEnabled: boolean;
}

export interface PreferenceStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const defaultPreferences: AppPreferences = {
  onboardingCompleted: false,
  onboardingStep: 1,
  weekStartDay: 1,
  defaultTemplate: "standard",
  expressionStyle: "professional",
  aiSetupSkipped: false,
  anonymousTelemetryEnabled: false,
};

const storageKey = "weekly-preferences-v1";

export function loadPreferences(storage: PreferenceStorage): AppPreferences {
  const value = storage.getItem(storageKey);
  if (!value) return { ...defaultPreferences };
  try {
    const parsed = JSON.parse(value) as Partial<AppPreferences>;
    return {
      onboardingCompleted: parsed.onboardingCompleted === true,
      onboardingStep:
        parsed.onboardingStep === 2 || parsed.onboardingStep === 3
          ? parsed.onboardingStep
          : 1,
      weekStartDay: parsed.weekStartDay === 7 ? 7 : 1,
      defaultTemplate:
        parsed.defaultTemplate === "concise" ? "concise" : "standard",
      expressionStyle:
        parsed.expressionStyle === "results" ||
        parsed.expressionStyle === "natural"
          ? parsed.expressionStyle
          : "professional",
      aiSetupSkipped: parsed.aiSetupSkipped === true,
      anonymousTelemetryEnabled: parsed.anonymousTelemetryEnabled === true,
    };
  } catch {
    return { ...defaultPreferences };
  }
}

export function savePreferences(
  storage: PreferenceStorage,
  preferences: AppPreferences,
): void {
  storage.setItem(storageKey, JSON.stringify(preferences));
}

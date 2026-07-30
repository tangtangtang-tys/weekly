import { describe, expect, it } from "vitest";
import {
  defaultPreferences,
  loadPreferences,
  savePreferences,
  type PreferenceStorage,
} from "./preferences";

class MemoryStorage implements PreferenceStorage {
  private value = new Map<string, string>();
  getItem(key: string): string | null {
    return this.value.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.value.set(key, value);
  }
}

describe("first-run preferences", () => {
  it("defaults anonymous telemetry to off", () => {
    const preferences = loadPreferences(new MemoryStorage());
    expect(preferences).toEqual(defaultPreferences);
    expect(preferences.anonymousTelemetryEnabled).toBe(false);
  });

  it("persists an interrupted onboarding step and completion state", () => {
    const storage = new MemoryStorage();
    savePreferences(storage, {
      ...defaultPreferences,
      onboardingStep: 2,
      weekStartDay: 7,
    });
    expect(loadPreferences(storage)).toMatchObject({
      onboardingCompleted: false,
      onboardingStep: 2,
      weekStartDay: 7,
    });

    savePreferences(storage, {
      ...loadPreferences(storage),
      onboardingCompleted: true,
      onboardingStep: 3,
    });
    expect(loadPreferences(storage).onboardingCompleted).toBe(true);
  });

  it("recovers safely from corrupted local preference data", () => {
    const storage = new MemoryStorage();
    storage.setItem("weekly-preferences-v1", "not-json");
    expect(loadPreferences(storage)).toEqual(defaultPreferences);
  });
});

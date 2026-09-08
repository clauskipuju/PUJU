import { afterEach, describe, expect, it } from "vitest";
import {
  NOTIFICATION_SOUND_STORAGE_KEY,
  isNotificationSoundEnabled,
  parseSoundPreference,
  playMessageReceivedSound,
  playMessageSentSound,
  playNotificationSound,
  setNotificationSoundsEnabled,
  showHiddenTabNotification,
} from "./notificationSound.js";

describe("parseSoundPreference", () => {
  it("defaults to on", () => {
    expect(parseSoundPreference(null)).toBe(true);
    expect(parseSoundPreference("")).toBe(true);
    expect(parseSoundPreference("true")).toBe(true);
  });

  it("treats falsey stored values as off", () => {
    expect(parseSoundPreference("false")).toBe(false);
    expect(parseSoundPreference("0")).toBe(false);
    expect(parseSoundPreference("off")).toBe(false);
  });
});

describe("notification sound setting", () => {
  afterEach(() => {
    if (typeof globalThis.localStorage?.removeItem === "function") {
      globalThis.localStorage.removeItem(NOTIFICATION_SOUND_STORAGE_KEY);
    }
  });

  it("defaults to enabled without localStorage", () => {
    expect(isNotificationSoundEnabled()).toBe(true);
  });

  it("persists off and on when localStorage exists", () => {
    const store = new Map();
    globalThis.localStorage = {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: (key) => store.delete(key),
    };

    expect(isNotificationSoundEnabled()).toBe(true);
    setNotificationSoundsEnabled(false);
    expect(store.get(NOTIFICATION_SOUND_STORAGE_KEY)).toBe("false");
    expect(isNotificationSoundEnabled()).toBe(false);
    setNotificationSoundsEnabled(true);
    expect(isNotificationSoundEnabled()).toBe(true);
  });

  it("fails gracefully when Web Audio is unavailable", () => {
    expect(playNotificationSound()).toBe(false);
    expect(playMessageReceivedSound()).toBe(false);
    expect(playMessageSentSound()).toBe(false);
  });

  it("does not invent a device notification when the tab is visible or permission is missing", () => {
    expect(showHiddenTabNotification({ title: "Test", body: "Hello" })).toBe(false);
  });
});

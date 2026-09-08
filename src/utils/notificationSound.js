export const NOTIFICATION_SOUND_STORAGE_KEY = "puju_notification_sounds_enabled";

const DEFAULT_ENABLED = true;
const MASTER_GAIN = 0.09;

let audioContext = null;
let unlocked = false;
let unlockBound = false;
let lastPlayedAt = 0;

function getLocalStorage() {
  try {
    const runtime = typeof window !== "undefined" ? window : globalThis;
    return runtime?.localStorage || null;
  } catch {
    return null;
  }
}

export function parseSoundPreference(value) {
  if (value == null || value === "") {
    return DEFAULT_ENABLED;
  }

  const normalized = String(value).trim().toLowerCase();
  if (normalized === "false" || normalized === "0" || normalized === "off") {
    return false;
  }

  return true;
}

export function isNotificationSoundEnabled() {
  const storage = getLocalStorage();
  if (!storage) {
    return DEFAULT_ENABLED;
  }

  try {
    return parseSoundPreference(
      storage.getItem(NOTIFICATION_SOUND_STORAGE_KEY)
    );
  } catch {
    return DEFAULT_ENABLED;
  }
}

export function setNotificationSoundsEnabled(enabled) {
  const storage = getLocalStorage();
  const next = Boolean(enabled);

  try {
    storage?.setItem(
      NOTIFICATION_SOUND_STORAGE_KEY,
      next ? "true" : "false"
    );
  } catch {
    // Ignore storage failures; playback still checks the stored value when possible.
  }

  if (next) {
    unlockAudio();
  }

  return next;
}

function getAudioContext() {
  const runtime = typeof window !== "undefined" ? window : globalThis;
  const AudioContextImpl = runtime?.AudioContext || runtime?.webkitAudioContext;
  if (!AudioContextImpl) {
    return null;
  }

  if (!audioContext) {
    try {
      audioContext = new AudioContextImpl();
    } catch {
      return null;
    }
  }

  return audioContext;
}

export function unlockAudio() {
  const context = getAudioContext();
  if (!context) {
    return false;
  }

  if (context.state === "suspended") {
    context.resume().then(() => {
      unlocked = true;
    }).catch(() => {
      unlocked = false;
    });
  } else {
    unlocked = true;
  }

  return true;
}

export function bindAudioUnlockOnUserGesture() {
  if (unlockBound || typeof document === "undefined") {
    return;
  }

  unlockBound = true;
  const unlock = () => {
    unlockAudio();
  };

  document.addEventListener("pointerdown", unlock, { capture: true, passive: true });
  document.addEventListener("keydown", unlock, { capture: true, passive: true });
  document.addEventListener("touchstart", unlock, { capture: true, passive: true });
}

function tone(context, start, frequency, duration, peak = MASTER_GAIN) {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peak, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.02);
}

function playPattern(pattern) {
  if (!isNotificationSoundEnabled()) {
    return false;
  }

  const nowMs = Date.now();
  if (nowMs - lastPlayedAt < 120) {
    return false;
  }

  const context = getAudioContext();
  if (!context) {
    return false;
  }

  if (context.state === "suspended") {
    context.resume().catch(() => {});
    return false;
  }

  try {
    const start = context.currentTime;
    pattern.forEach((note) => {
      tone(context, start + note.at, note.frequency, note.duration, note.peak);
    });
    lastPlayedAt = nowMs;
    return true;
  } catch {
    return false;
  }
}

export function playNotificationSound() {
  return playPattern([
    { at: 0, frequency: 880, duration: 0.09, peak: 0.08 },
    { at: 0.1, frequency: 1174, duration: 0.11, peak: 0.07 },
  ]);
}

export function playMessageReceivedSound() {
  return playPattern([
    { at: 0, frequency: 740, duration: 0.08, peak: 0.07 },
    { at: 0.09, frequency: 988, duration: 0.1, peak: 0.06 },
  ]);
}

export function playMessageSentSound() {
  return playPattern([
    { at: 0, frequency: 1200, duration: 0.05, peak: 0.055 },
    { at: 0.05, frequency: 1480, duration: 0.06, peak: 0.045 },
  ]);
}

export function showHiddenTabNotification({ title, body } = {}) {
  if (typeof document === "undefined" || typeof Notification === "undefined") {
    return false;
  }
  if (document.visibilityState === "visible") {
    return false;
  }
  if (Notification.permission !== "granted") {
    return false;
  }

  try {
    const notification = new Notification(String(title || "KIPUJU"), {
      body: String(body || "").slice(0, 180),
      icon: "/favicon.svg",
    });
    notification.onclick = () => {
      window.focus();
      window.location.href = "/notifications";
      notification.close();
    };
    return true;
  } catch {
    return false;
  }
}

bindAudioUnlockOnUserGesture();

"use strict";

import { loadTimerData, saveTimerData } from "./storage.js";

const STORAGE_KEY = "aether.timer.v1";
const feedback = document.getElementById("settings-feedback");
let isPersisting = false;

export function initDeepFocus() {
  document.addEventListener("visibilitychange", () => reconcileInterruption());
  document.addEventListener("resume", () => reconcileInterruption());
  window.addEventListener("pageshow", () => reconcileInterruption());
  window.addEventListener("focus", () => reconcileInterruption());
  window.addEventListener("pagehide", () => {
    reconcileInterruption(Date.now(), true);
  });
  window.addEventListener("aether:timer-data-changed", () => reconcileInterruption());
  window.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEY) reconcileInterruption();
  });

  reconcileInterruption();
}

function reconcileInterruption(timestamp = Date.now(), pageIsLeaving = false) {
  if (isPersisting) return;

  let data;
  try {
    data = loadTimerData();
  } catch (error) {
    reportError(error);
    return;
  }

  const shouldTrack =
    data.settings.deepFocusEnabled &&
    data.activeSession?.status === "running" &&
    (document.visibilityState === "hidden" || pageIsLeaving);
  let changed = false;

  if (shouldTrack) {
    const session = data.activeSession;
    const hasOpenInterruption = session.interruptions.some(
      (item) => item.endedAt === null
    );
    if (!hasOpenInterruption && timestamp >= session.startedAt) {
      session.interruptions.push({ startedAt: timestamp, endedAt: null });
      changed = true;
    }
  }

  if (!shouldTrack) {
    const activeSession = data.activeSession;
    if (activeSession) {
      const boundary = activeSession.status === "paused"
        ? activeSession.pausedAt
        : activeSession.status === "review"
          ? activeSession.reviewEndedAt
          : timestamp;
      changed = closeOpenInterruption(activeSession, boundary) || changed;
    }

    data.completedSessions.forEach((session) => {
      changed = closeOpenInterruption(session, session.endedAt) || changed;
    });
  }

  if (!changed) return;

  isPersisting = true;
  try {
    saveTimerData(data);
    feedback.textContent = "";
  } catch (error) {
    reportError(error);
  } finally {
    isPersisting = false;
  }
}

function closeOpenInterruption(session, boundary) {
  if (!Array.isArray(session.interruptions) || !Number.isFinite(boundary)) {
    return false;
  }

  let changed = false;
  session.interruptions.forEach((interruption) => {
    if (interruption.endedAt !== null) return;
    interruption.endedAt = Math.max(
      interruption.startedAt,
      Math.min(Date.now(), boundary)
    );
    changed = true;
  });
  return changed;
}

function reportError(error) {
  console.error(error);
  feedback.textContent =
    `${error.message} Deep Focus interruption data could not be updated.`;
}

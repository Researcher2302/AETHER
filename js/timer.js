"use strict";

import { loadTimerData, saveTimerData } from "./storage.js";

const SUBJECTS = ["Physics", "Chemistry", "Biology", "Mathematics"];
const SUBJECT_COLORS = {
  Physics: "56, 189, 248",
  Chemistry: "52, 211, 153",
  Biology: "167, 139, 250",
  Mathematics: "251, 191, 36",
};
const LONG_SESSION_REVIEW_MS = 12 * 60 * 60 * 1000;
const DISPLAY_REFRESH_MS = 250;

const elements = {
  status: document.getElementById("timer-status"),
  display: document.getElementById("timer-display"),
  subjectGrid: document.getElementById("subject-grid"),
  subjectButtons: [...document.querySelectorAll(".subject-button")],
  startButton: document.getElementById("start-button"),
  pauseButton: document.getElementById("pause-button"),
  resumeButton: document.getElementById("resume-button"),
  finishButton: document.getElementById("finish-button"),
  timerPanel: document.querySelector(".timer-panel"),
  zenToggle: document.getElementById("zen-toggle"),
  zenOverlay: document.getElementById("zen-focus-overlay"),
  zenContent: document.getElementById("zen-focus-content"),
  soundToggle: document.getElementById("sound-toggle"),
  feedback: document.getElementById("timer-feedback"),
  reviewModal: document.getElementById("timer-review-modal"),
  reviewSummary: document.getElementById("timer-review-summary"),
  reviewNotice: document.getElementById("timer-review-notice"),
  keepSessionButton: document.getElementById("keep-session-button"),
  saveSessionButton: document.getElementById("save-session-button"),
  addTimeButton: document.getElementById("add-time-button"),
  addTimeModal: document.getElementById("add-time-modal"),
  addTimeForm: document.getElementById("add-time-form"),
  addTimeSubject: document.getElementById("add-time-subject"),
  addTimeDate: document.getElementById("add-time-date"),
  addTimeHours: document.getElementById("add-time-hours"),
  addTimeMinutes: document.getElementById("add-time-minutes"),
  addTimeFeedback: document.getElementById("add-time-feedback"),
  closeAddTimeButton: document.getElementById("close-add-time-button"),
  cancelAddTimeButton: document.getElementById("cancel-add-time-button"),
};

let data;
let selectedSubject = "";
let completedSession = null;
let timerInterval = null;
let storageAvailable = true;
let audioContext = null;
let noiseSource = null;
let noiseFilter = null;
let noiseGain = null;
let soundTogglePending = false;
let zenModeActive = false;
let zenPlaceholder = null;
let zenReturnFocus = null;

export function initTimer() {
  elements.soundToggle.addEventListener("click", toggleCosmicNoise);
  elements.zenToggle.addEventListener("click", () => {
    if (zenModeActive) {
      exitZenFocus();
    } else {
      enterZenFocus();
    }
  });
  try {
    data = loadTimerData();
    reviewLongRunningSession();
  } catch (error) {
    storageAvailable = false;
    console.error(error);
    elements.feedback.textContent = `${error.message} Timer controls are unavailable.`;
    disableControls();
    return;
  }

  elements.subjectButtons.forEach((button) => {
    button.addEventListener("click", () => {
      if (data.activeSession) return;
      selectedSubject = button.dataset.subject;
      setFeedback("");
      renderTimer();
    });
  });

  elements.startButton.addEventListener("click", startSession);
  elements.pauseButton.addEventListener("click", pauseSession);
  elements.resumeButton.addEventListener("click", resumeSession);
  elements.finishButton.addEventListener("click", finishSession);
  elements.saveSessionButton.addEventListener("click", saveReviewedSession);
  elements.keepSessionButton.addEventListener("click", keepSessionPaused);
  elements.addTimeButton.addEventListener("click", openAddTimeModal);
  elements.addTimeForm.addEventListener("submit", saveManualSession);
  elements.closeAddTimeButton.addEventListener("click", closeAddTimeModal);
  elements.cancelAddTimeButton.addEventListener("click", closeAddTimeModal);

  elements.reviewModal.addEventListener("click", (event) => {
    if (event.target === elements.reviewModal) keepSessionPaused();
  });

  elements.addTimeModal.addEventListener("click", (event) => {
    if (event.target === elements.addTimeModal) closeAddTimeModal();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && zenModeActive) {
      exitZenFocus();
      return;
    }
    if (event.key === "Escape" && !elements.reviewModal.hidden) keepSessionPaused();
    if (event.key === "Escape" && !elements.addTimeModal.hidden) closeAddTimeModal();
  });

  document.addEventListener("visibilitychange", handleVisibilityChange);
  document.addEventListener("resume", refreshFromPersistedState);
  window.addEventListener("pageshow", refreshFromPersistedState);
  window.addEventListener("focus", refreshFromPersistedState);
  window.addEventListener("storage", handleStorageChange);
  window.addEventListener("aether:timer-data-changed", handleTimerDataChanged);
  renderTimer();
  if (data.activeSession?.status === "review") showReviewDialog();
  syncTimerInterval();
}

async function toggleCosmicNoise() {
  if (noiseSource) {
    stopCosmicNoise();
    return;
  }
  if (soundTogglePending) return;

  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) {
    setFeedback("Cosmic Noise is not supported by this browser.");
    return;
  }

  soundTogglePending = true;
  elements.soundToggle.disabled = true;
  let source;
  let filter;
  let gain;
  let sourceStarted = false;
  try {
    if (!audioContext || audioContext.state === "closed") {
      audioContext = new AudioContextClass();
    }
    await audioContext.resume();

    const buffer = createBrownNoiseBuffer(audioContext);
    source = audioContext.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    filter = audioContext.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(180, audioContext.currentTime);
    gain = audioContext.createGain();
    gain.gain.setValueAtTime(0, audioContext.currentTime);
    gain.gain.linearRampToValueAtTime(0.1, audioContext.currentTime + 0.6);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(audioContext.destination);

    noiseSource = source;
    noiseFilter = filter;
    noiseGain = gain;
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
      if (noiseSource === source) {
        noiseSource = null;
        noiseFilter = null;
        noiseGain = null;
        updateSoundToggle(false);
      }
    };
    source.start();
    sourceStarted = true;
    updateSoundToggle(true);
    setFeedback("");
  } catch (error) {
    if (sourceStarted) source.stop();
    source?.disconnect();
    filter?.disconnect();
    gain?.disconnect();
    noiseSource = null;
    noiseFilter = null;
    noiseGain = null;
    updateSoundToggle(false);
    console.error(error);
    setFeedback(`Cosmic Noise could not start: ${error.message}`);
  } finally {
    soundTogglePending = false;
    elements.soundToggle.disabled = false;
  }
}

function stopCosmicNoise() {
  const source = noiseSource;
  const filter = noiseFilter;
  const gain = noiseGain;
  if (!source || !audioContext || !gain) return;

  const stopAt = audioContext.currentTime + 0.35;
  gain.gain.cancelScheduledValues(audioContext.currentTime);
  gain.gain.setTargetAtTime(0, audioContext.currentTime, 0.08);
  noiseSource = null;
  noiseFilter = null;
  noiseGain = null;
  source.onended = () => {
    source.disconnect();
    filter?.disconnect();
    gain.disconnect();
  };
  source.stop(stopAt);
  updateSoundToggle(false);
}

function createBrownNoiseBuffer(context) {
  const durationSeconds = 4;
  const buffer = context.createBuffer(
    1,
    context.sampleRate * durationSeconds,
    context.sampleRate
  );
  const samples = buffer.getChannelData(0);
  let brown = 0;
  for (let index = 0; index < samples.length; index += 1) {
    const white = Math.random() * 2 - 1;
    // Integrating white noise produces the low-frequency emphasis of brown noise.
    brown = (brown + 0.02 * white) / 1.02;
    samples[index] = brown * 3.5;
  }
  return buffer;
}

function updateSoundToggle(enabled) {
  elements.soundToggle.textContent = enabled ? "Cosmic Noise" : "Sound: Off";
  elements.soundToggle.setAttribute("aria-pressed", String(enabled));
}

function startSession() {
  if (!storageAvailable) return;
  if (!SUBJECTS.includes(selectedSubject)) {
    setFeedback("Choose a subject before starting.");
    return;
  }

  try {
    const latestData = loadTimerData();
    if (latestData.activeSession) {
      data = latestData;
      setFeedback("A focus session is already active in this browser.");
      renderTimer();
      return;
    }

    const now = Date.now();
    const nextData = {
      ...latestData,
      activeSession: {
        id: createSessionId(),
        subject: selectedSubject,
        startedAt: now,
        status: "running",
        pausedAt: null,
        pauses: [],
        reviewEndedAt: null,
        reviewReason: null,
      },
    };
    saveTimerData(nextData);
    data = nextData;
    setFeedback("");
    renderTimer();
    triggerTimerHaptic();
  } catch (error) {
    reportStorageError(error);
  }
}

function pauseSession() {
  const session = data.activeSession;
  if (!session || session.status !== "running") return;

  const now = Date.now();
  if (now < session.startedAt) {
    setFeedback("The device clock changed unexpectedly. The session was not modified.");
    return;
  }

  const nextSession = copySession(session);
  nextSession.status = "paused";
  nextSession.pausedAt = now;
  nextSession.pauses.push({ startedAt: now, endedAt: null });
  if (persistAndRender({ ...data, activeSession: nextSession })) triggerTimerHaptic();
}

function resumeSession() {
  const session = data.activeSession;
  if (!session || session.status !== "paused") return;

  const now = Date.now();
  const openPause = session.pauses[session.pauses.length - 1];
  if (!openPause || openPause.endedAt !== null || now < openPause.startedAt) {
    setFeedback("The saved pause state is invalid. Your session data was preserved.");
    return;
  }

  const nextSession = copySession(session);
  nextSession.pauses[nextSession.pauses.length - 1].endedAt = now;
  nextSession.pausedAt = null;
  nextSession.status = "running";
  persistAndRender({ ...data, activeSession: nextSession });
}

function finishSession() {
  const session = data.activeSession;
  if (!session || !["running", "paused"].includes(session.status)) return;

  const now = Date.now();
  if (now < session.startedAt) {
    setFeedback("The device clock changed unexpectedly. The session was not modified.");
    return;
  }

  const nextSession = copySession(session);
  nextSession.status = "review";
  nextSession.reviewEndedAt = now;
  nextSession.reviewReason = null;
  if (persistAndRender({ ...data, activeSession: nextSession })) {
    triggerTimerHaptic();
    showReviewDialog();
  }
}

function reviewLongRunningSession() {
  const session = data.activeSession;
  if (!session || session.status !== "running") return;

  const elapsed = getFocusedDuration(session, Date.now());
  if (elapsed < LONG_SESSION_REVIEW_MS) return;

  const nextSession = copySession(session);
  nextSession.status = "review";
  nextSession.reviewEndedAt = Date.now();
  nextSession.reviewReason = "long-running";
  const nextData = { ...data, activeSession: nextSession };
  saveTimerData(nextData);
  data = nextData;
}

function saveReviewedSession() {
  let latestData;
  try {
    latestData = loadTimerData();
  } catch (error) {
    reportStorageError(error);
    return;
  }

  const session = latestData.activeSession;
  if (!session || session.status !== "review") return;

  const endedAt = session.reviewEndedAt;
  const durationMs = getFocusedDuration(session, endedAt);
  if (!Number.isFinite(durationMs) || durationMs < 0 || endedAt < session.startedAt) {
    setFeedback("This session has invalid timestamps and was not saved.");
    return;
  }

  if (latestData.completedSessions.some((item) => item.id === session.id)) {
    data = latestData;
    closeReviewDialog();
    completedSession = latestData.completedSessions.find((item) => item.id === session.id);
    setFeedback("This session was already saved; no duplicate was created.");
    renderTimer();
    return;
  }

  if (data.activeSession?.id !== session.id) {
    reportStorageError(new Error("This session was already saved; no duplicate was created."));
    return;
  }

  const completed = {
    id: session.id,
    subject: session.subject,
    startedAt: session.startedAt,
    endedAt,
    durationMs,
    pauses: session.pauses.map((pause) => ({ ...pause })),
    interruptions: Array.isArray(session.interruptions)
      ? session.interruptions.map((interruption) => ({ ...interruption }))
      : [],
    source: "timer",
  };

  const nextData = {
    ...latestData,
    activeSession: null,
    completedSessions: [...latestData.completedSessions, completed],
  };

  try {
    saveTimerData(nextData);
    data = nextData;
    completedSession = completed;
    selectedSubject = "";
    closeReviewDialog();
    setFeedback(`${completed.subject} session saved.`);
    renderTimer();
    window.dispatchEvent(
      new CustomEvent("aether:session-completed", {
        detail: { sessionId: completed.id },
      })
    );
  } catch (error) {
    reportStorageError(error);
  }
}

function keepSessionPaused() {
  const session = data.activeSession;
  if (!session || session.status !== "review") {
    closeReviewDialog();
    return;
  }

  const nextSession = copySession(session);
  if (nextSession.pausedAt === null) {
    nextSession.pausedAt = nextSession.reviewEndedAt;
    nextSession.pauses.push({ startedAt: nextSession.reviewEndedAt, endedAt: null });
  }

  nextSession.status = "paused";
  nextSession.reviewEndedAt = null;
  nextSession.reviewReason = null;
  if (!persistAndRender({ ...data, activeSession: nextSession })) return;
  closeReviewDialog();
  setFeedback("Session kept paused. Resume it or finish it when ready.");
}

function openAddTimeModal() {
  if (data.activeSession && data.activeSession.status !== "paused") return;

  elements.addTimeForm.reset();
  elements.addTimeDate.value = getLocalDateInputValue(Date.now());
  elements.addTimeDate.max = elements.addTimeDate.value;
  elements.addTimeFeedback.textContent = "";
  elements.addTimeModal.hidden = false;
  elements.addTimeSubject.focus();
}

function closeAddTimeModal() {
  elements.addTimeModal.hidden = true;
  if (!elements.addTimeButton.hidden) {
    elements.addTimeButton.focus();
  }
}

function saveManualSession(event) {
  event.preventDefault();
  if (!storageAvailable) return;

  const subject = elements.addTimeSubject.value;
  const dateValue = elements.addTimeDate.value;
  const hours = Number(elements.addTimeHours.value);
  const minutes = Number(elements.addTimeMinutes.value);
  const durationMs = hours * 60 * 60 * 1000 + minutes * 60 * 1000;
  if (
    !SUBJECTS.includes(subject) ||
    !isValidDateInput(dateValue) ||
    dateValue > getLocalDateInputValue(Date.now()) ||
    !Number.isSafeInteger(hours) ||
    hours < 0 ||
    !Number.isInteger(minutes) ||
    minutes < 0 ||
    minutes > 59 ||
    !Number.isSafeInteger(durationMs) ||
    durationMs <= 0
  ) {
    elements.addTimeFeedback.textContent =
      "Choose a subject and date, then enter a duration greater than zero.";
    return;
  }

  try {
    const latestData = loadTimerData();
    if (latestData.activeSession && latestData.activeSession.status !== "paused") {
      data = latestData;
      renderTimer();
      closeAddTimeModal();
      setFeedback("Pause or finish the active session before adding time.");
      return;
    }

    const endedAt = getTimestampOnDate(dateValue);
    const session = {
      id: createSessionId(),
      subject,
      startedAt: endedAt - durationMs,
      endedAt,
      durationMs,
      pauses: [],
      interruptions: [],
    };
    latestData.completedSessions.push(session);
    saveTimerData(latestData);
    data = latestData;
    completedSession = session;
    closeAddTimeModal();
    setFeedback("Time added.");
    renderTimer();
  } catch (error) {
    console.error(error);
    elements.addTimeFeedback.textContent = error.message;
  }
}

function showReviewDialog() {
  const session = data.activeSession;
  if (!session || session.status !== "review") return;

  const durationMs = getFocusedDuration(session, session.reviewEndedAt);
  elements.reviewSummary.textContent =
    `${session.subject} · ${formatDuration(durationMs)} of focused time`;
  elements.reviewNotice.hidden = session.reviewReason !== "long-running";
  if (session.reviewReason === "long-running") {
    elements.reviewNotice.textContent =
      "This session ran for an unusually long time. Review the duration before saving; keeping it paused will preserve the session without adding more time.";
  }
  const shouldFocusDialog = elements.reviewModal.hidden;
  elements.reviewModal.hidden = false;
  if (shouldFocusDialog) elements.saveSessionButton.focus();
}

function closeReviewDialog() {
  elements.reviewModal.hidden = true;
}

function refreshTimer() {
  if (!storageAvailable || !data) return;

  const session = data.activeSession;
  if (session?.status === "running") {
    const elapsed = getFocusedDuration(session, Date.now());
    if (elapsed >= LONG_SESSION_REVIEW_MS) {
      const nextSession = copySession(session);
      nextSession.status = "review";
      nextSession.reviewEndedAt = Date.now();
      nextSession.reviewReason = "long-running";
      const nextData = { ...data, activeSession: nextSession };
      try {
        saveTimerData(nextData);
        data = nextData;
        showReviewDialog();
      } catch (error) {
        reportStorageError(error);
      }
    }
  }

  renderTimer();
}

function handleVisibilityChange() {
  if (document.visibilityState === "visible") {
    refreshFromPersistedState();
  } else {
    refreshTimer();
  }
}

function refreshFromPersistedState() {
  if (!storageAvailable) return;

  try {
    data = loadTimerData();
    syncTimerInterval();
    if (data.activeSession?.status === "review") {
      showReviewDialog();
    } else {
      closeReviewDialog();
    }
    refreshTimer();
  } catch (error) {
    reportStorageError(error);
  }
}

function handleTimerDataChanged() {
  refreshFromPersistedState();
  if (data && !data.activeSession) {
    completedSession = null;
    renderTimer();
  }
}

function syncTimerInterval() {
  if (data.activeSession && timerInterval === null) {
    timerInterval = window.setInterval(refreshTimer, DISPLAY_REFRESH_MS);
  } else if (!data.activeSession && timerInterval !== null) {
    window.clearInterval(timerInterval);
    timerInterval = null;
  }
}

function handleStorageChange(event) {
  if (event.key !== "aether.timer.v1") return;

  refreshFromPersistedState();
}

function persistAndRender(nextData) {
  try {
    saveTimerData(nextData);
    data = nextData;
    setFeedback("");
    renderTimer();
    return true;
  } catch (error) {
    reportStorageError(error);
    return false;
  }
}

function renderTimer() {
  const session = data.activeSession;
  const subjectGridDisabled = Boolean(session);
  const auraSubject = session?.subject || completedSession?.subject || selectedSubject;
  elements.timerPanel.style.setProperty(
    "--subject-rgb",
    SUBJECT_COLORS[auraSubject] || SUBJECT_COLORS.Physics
  );
  elements.timerPanel.classList.toggle(
    "is-session-active",
    Boolean(session && ["running", "paused"].includes(session.status))
  );
  if ((!session || session.status === "review") && zenModeActive) exitZenFocus(false);
  elements.zenToggle.disabled =
    !storageAvailable || !session || !["running", "paused"].includes(session.status);
  updateZenToggle(zenModeActive);

  elements.subjectButtons.forEach((button) => {
    button.disabled = subjectGridDisabled;
    button.setAttribute("aria-pressed", String(button.dataset.subject === selectedSubject));
  });

  elements.startButton.hidden = Boolean(session);
  elements.pauseButton.hidden = session?.status !== "running";
  elements.resumeButton.hidden = session?.status !== "paused";
  elements.finishButton.hidden = !session || !["running", "paused"].includes(session.status);
  elements.addTimeButton.hidden =
    session?.status === "running" || session?.status === "review";
  elements.startButton.disabled = !selectedSubject || !storageAvailable;

  if (session?.status === "running") {
    elements.status.textContent = `${session.subject} · Running`;
    elements.display.textContent = formatDuration(getFocusedDuration(session, Date.now()));
  } else if (session?.status === "paused") {
    elements.status.textContent = `${session.subject} · Paused`;
    elements.display.textContent = formatDuration(getFocusedDuration(session, Date.now()));
  } else if (session?.status === "review") {
    elements.status.textContent = `${session.subject} · Awaiting review`;
    elements.display.textContent = formatDuration(getFocusedDuration(session, session.reviewEndedAt));
  } else if (completedSession) {
    elements.status.textContent = `${completedSession.subject} · Completed`;
    elements.display.textContent = formatDuration(completedSession.durationMs);
  } else {
    elements.status.textContent = selectedSubject ? `${selectedSubject} · Ready` : "Choose a subject";
    elements.display.textContent = "00:00:00";
  }

  document.title =
    session && ["running", "paused"].includes(session.status)
      ? `${elements.display.textContent} · ${session.subject}${
          session.status === "paused" ? " (Paused)" : ""
        } | AETHER`
      : "AETHER";
}

function enterZenFocus() {
  const session = data.activeSession;
  if (!session || !["running", "paused"].includes(session.status)) return;

  zenReturnFocus = document.activeElement;
  zenPlaceholder = document.createElement("div");
  zenPlaceholder.className = "zen-placeholder";
  elements.timerPanel.replaceWith(zenPlaceholder);
  elements.zenContent.appendChild(elements.timerPanel);
  elements.zenOverlay.hidden = false;
  document.body.classList.add("is-zen-focus");
  document.querySelector(".app-shell").inert = true;
  zenModeActive = true;
  updateZenToggle(true);
  elements.zenToggle.focus();
}

function exitZenFocus(restoreFocus = true) {
  if (!zenModeActive) return;

  if (zenPlaceholder?.parentNode) {
    zenPlaceholder.replaceWith(elements.timerPanel);
  }
  elements.zenOverlay.hidden = true;
  document.body.classList.remove("is-zen-focus");
  document.querySelector(".app-shell").inert = false;
  zenPlaceholder = null;
  zenModeActive = false;
  updateZenToggle(false);
  if (
    restoreFocus &&
    typeof zenReturnFocus?.focus === "function" &&
    !elements.zenToggle.disabled
  ) {
    elements.zenToggle.focus();
  }
  zenReturnFocus = null;
}

function updateZenToggle(isActive) {
  elements.zenToggle.setAttribute("aria-pressed", String(isActive));
  elements.zenToggle.setAttribute(
    "aria-label",
    isActive ? "Exit Zen Focus" : "Enter Zen Focus"
  );
  elements.zenToggle.querySelector("span").textContent = isActive ? "Exit Zen" : "Zen";
}

function getFocusedDuration(session, timestamp) {
  // Recalculate from persisted timestamps; display refreshes never increment elapsed time.
  if (!Number.isFinite(timestamp) || timestamp < session.startedAt) return 0;
  let pausedDuration = 0;
  for (const pause of session.pauses) {
    const pauseEnd = pause.endedAt === null ? timestamp : Math.min(pause.endedAt, timestamp);
    if (pauseEnd < pause.startedAt) return 0;
    pausedDuration += pauseEnd - pause.startedAt;
  }
  return Math.max(0, timestamp - session.startedAt - pausedDuration);
}

function copySession(session) {
  return {
    ...session,
    pauses: session.pauses.map((pause) => ({ ...pause })),
    interruptions: Array.isArray(session.interruptions)
      ? session.interruptions.map((interruption) => ({ ...interruption }))
      : [],
  };
}

function formatDuration(durationMs) {
  const totalSeconds = Math.floor(Math.max(0, durationMs) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((value) => String(value).padStart(2, "0")).join(":");
}

function createSessionId() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function getLocalDateInputValue(timestamp) {
  const date = new Date(timestamp);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function getTimestampOnDate(dateValue) {
  const [year, month, day] = dateValue.split("-").map(Number);
  const date = new Date();
  date.setFullYear(year, month - 1, day);
  if (getLocalDateInputValue(date.getTime()) !== dateValue) {
    throw new Error("Choose a valid date.");
  }
  return date.getTime();
}

function isValidDateInput(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(0);
  date.setFullYear(year, month - 1, day);
  return getLocalDateInputValue(date.getTime()) === value;
}

function setFeedback(message) {
  elements.feedback.textContent = message;
}

function triggerTimerHaptic() {
  if (window.matchMedia("(pointer: coarse)").matches) navigator.vibrate?.(12);
}

function disableControls() {
  [
    ...elements.subjectButtons,
    elements.startButton,
    elements.pauseButton,
    elements.resumeButton,
    elements.finishButton,
    elements.zenToggle,
  ].forEach((button) => {
    button.disabled = true;
  });
}

function reportStorageError(error) {
  console.error(error);
  setFeedback(`${error.message} Your saved session data was preserved.`);
}

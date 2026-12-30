"use strict";

import { getSessionFocusMs } from "./focus-stats.js";
import { loadTimerData, saveTimerData } from "./storage.js";

const SUBJECTS = ["Physics", "Chemistry", "Biology", "Mathematics"];

const elements = {
  list: document.getElementById("history-list"),
  feedback: document.getElementById("history-feedback"),
  modal: document.getElementById("session-edit-modal"),
  form: document.getElementById("session-edit-form"),
  subject: document.getElementById("session-subject-input"),
  startedAt: document.getElementById("session-start-input"),
  endedAt: document.getElementById("session-end-input"),
  pauseList: document.getElementById("pause-editor-list"),
  addPause: document.getElementById("add-pause-button"),
  interruptionNote: document.getElementById("history-interruption-note"),
  durationPreview: document.getElementById("session-duration-preview"),
  formFeedback: document.getElementById("session-edit-feedback"),
  closeButton: document.getElementById("close-session-edit-button"),
  cancelButton: document.getElementById("cancel-session-edit-button"),
};

let editingSessionId = null;
let editingSessionSnapshot = "";
let returnFocus = null;

export function initHistory() {
  elements.form.addEventListener("submit", saveSession);
  elements.form.addEventListener("input", updateDurationPreview);
  elements.addPause.addEventListener("click", () => {
    addPauseEditor();
    updateDurationPreview();
  });
  elements.closeButton.addEventListener("click", closeSessionEditor);
  elements.cancelButton.addEventListener("click", closeSessionEditor);
  elements.modal.addEventListener("click", (event) => {
    if (event.target === elements.modal) closeSessionEditor();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !elements.modal.hidden) {
      closeSessionEditor();
    }
  });
  window.addEventListener("aether:timer-data-changed", refreshHistory);
  window.addEventListener("storage", (event) => {
    if (event.key === "aether.timer.v1") refreshHistory();
  });

  refreshHistory();
}

function refreshHistory() {
  try {
    const data = loadTimerData();
    const sessions = [...data.completedSessions].sort(
      (first, second) => second.endedAt - first.endedAt
    );
    elements.list.replaceChildren();
    elements.feedback.hidden = true;

    if (sessions.length === 0) {
      const empty = document.createElement("p");
      empty.className = "history-empty";
      empty.textContent = "Completed sessions will appear here.";
      elements.list.appendChild(empty);
      return;
    }

    sessions.forEach((session) => {
      elements.list.appendChild(createSessionRow(session));
    });
  } catch (error) {
    console.error(error);
    elements.feedback.textContent =
      `${error.message} History is unavailable; saved records were preserved.`;
    elements.feedback.hidden = false;
  }
}

function createSessionRow(session) {
  const row = document.createElement("article");
  row.className = "history-session";

  const main = document.createElement("div");
  main.className = "history-session-main";
  const heading = document.createElement("div");
  heading.className = "history-session-heading";
  const subject = document.createElement("strong");
  subject.textContent = session.subject;
  const duration = document.createElement("span");
  duration.className = "history-session-duration";
  duration.textContent = formatDuration(session.durationMs);
  heading.append(subject, duration);

  const copy = document.createElement("div");
  copy.className = "history-session-copy";
  const period = document.createElement("span");
  period.textContent = formatSessionPeriod(session.startedAt, session.endedAt);
  copy.appendChild(period);
  const interruptionCount = Array.isArray(session.interruptions)
    ? session.interruptions.length
    : 0;
  if (interruptionCount > 0) {
    const interruptions = document.createElement("span");
    interruptions.className = "history-interruption-count";
    interruptions.textContent =
      `${interruptionCount} ${interruptionCount === 1 ? "interruption" : "interruptions"} recorded`;
    copy.appendChild(interruptions);
  }
  main.append(heading, copy);

  const actions = document.createElement("div");
  actions.className = "history-session-actions";
  const editButton = document.createElement("button");
  editButton.type = "button";
  editButton.className = "history-action";
  editButton.textContent = "Edit";
  editButton.setAttribute("aria-label", `Edit ${session.subject} session`);
  editButton.addEventListener("click", () => openSessionEditor(session, editButton));

  const deleteButton = document.createElement("button");
  deleteButton.type = "button";
  deleteButton.className = "history-action is-destructive";
  deleteButton.textContent = "Delete";
  deleteButton.setAttribute("aria-label", `Delete ${session.subject} session`);
  deleteButton.addEventListener("click", () => deleteSession(session));
  actions.append(editButton, deleteButton);

  row.append(main, actions);
  return row;
}

function openSessionEditor(session, trigger) {
  editingSessionId = session.id;
  editingSessionSnapshot = JSON.stringify(session);
  returnFocus = trigger;
  elements.form.reset();
  elements.subject.value = session.subject;
  elements.startedAt.value = toLocalDateTimeValue(session.startedAt);
  elements.endedAt.value = toLocalDateTimeValue(session.endedAt);
  elements.pauseList.replaceChildren();
  [...session.pauses]
    .sort((first, second) => first.startedAt - second.startedAt)
    .forEach((pause) => addPauseEditor(pause));
  const interruptions = Array.isArray(session.interruptions)
    ? session.interruptions
    : [];
  elements.interruptionNote.hidden = interruptions.length === 0;
  elements.interruptionNote.textContent =
    `${interruptions.length} recorded ${interruptions.length === 1 ? "interruption remains" : "interruptions remain"} attached to this session. Keep the edited time range wide enough to include them.`;
  elements.formFeedback.textContent = "";
  updateDurationPreview();
  elements.modal.hidden = false;
  elements.subject.focus();
}

function addPauseEditor(pause = null) {
  const index = elements.pauseList.children.length + 1;
  const fieldset = document.createElement("fieldset");
  fieldset.className = "pause-editor-item";
  const legend = document.createElement("legend");
  legend.textContent = `Pause ${index}`;

  const fields = document.createElement("div");
  fields.className = "pause-editor-fields";
  const startLabel = createDateTimeField(
    `pause-start-${index}`,
    "Pause started",
    "pause-start",
    pause ? toLocalDateTimeValue(pause.startedAt) : ""
  );
  const endLabel = createDateTimeField(
    `pause-end-${index}`,
    "Pause ended",
    "pause-end",
    pause ? toLocalDateTimeValue(pause.endedAt) : ""
  );

  const removeButton = document.createElement("button");
  removeButton.type = "button";
  removeButton.className = "secondary-button pause-remove-button";
  removeButton.textContent = "Remove pause";
  removeButton.addEventListener("click", () => {
    fieldset.remove();
    [...elements.pauseList.children].forEach((item, itemIndex) => {
      item.querySelector("legend").textContent = `Pause ${itemIndex + 1}`;
    });
    updateDurationPreview();
  });

  fields.append(startLabel, endLabel, removeButton);
  fieldset.append(legend, fields);
  elements.pauseList.appendChild(fieldset);
}

function createDateTimeField(id, labelText, className, value) {
  const label = document.createElement("label");
  label.className = "form-field";
  label.htmlFor = id;
  label.appendChild(document.createTextNode(labelText));
  const input = document.createElement("input");
  input.id = id;
  input.className = className;
  input.type = "datetime-local";
  input.step = "0.001";
  input.required = true;
  input.value = value;
  label.appendChild(input);
  return label;
}

function closeSessionEditor() {
  elements.modal.hidden = true;
  editingSessionId = null;
  editingSessionSnapshot = "";
  if (returnFocus?.isConnected) returnFocus.focus();
}

function saveSession(event) {
  event.preventDefault();
  const subject = elements.subject.value;
  const startedAt = parseLocalDateTime(elements.startedAt.value);
  const endedAt = parseLocalDateTime(elements.endedAt.value);
  const pauses = readPauseEditors();

  if (!SUBJECTS.includes(subject)) {
    setFormFeedback("Choose one of the available subjects.");
    return;
  }
  if (
    !Number.isFinite(startedAt) ||
    !Number.isFinite(endedAt) ||
    startedAt > endedAt ||
    endedAt > Date.now()
  ) {
    setFormFeedback("Enter a valid session range that does not end in the future.");
    return;
  }
  if (!pauses || !arePausesValid(pauses, startedAt, endedAt)) {
    setFormFeedback("Each pause must be a valid, non-overlapping interval inside the session.");
    return;
  }

  let latestData;
  try {
    latestData = loadTimerData();
  } catch (error) {
    showHistoryError(error);
    return;
  }

  const existing = latestData.completedSessions.find(
    (session) => session.id === editingSessionId
  );
  if (!existing) {
    setFormFeedback("This session no longer exists. History was refreshed without changing other records.");
    refreshHistory();
    return;
  }
  if (JSON.stringify(existing) !== editingSessionSnapshot) {
    setFormFeedback("This session changed in another tab. Close the editor and review the latest record.");
    refreshHistory();
    return;
  }

  const interruptions = Array.isArray(existing.interruptions)
    ? existing.interruptions
    : [];
  if (
    interruptions.some(
      (item) =>
        item.startedAt < startedAt ||
        !Number.isFinite(item.endedAt) ||
        item.endedAt > endedAt
    )
  ) {
    setFormFeedback("Keep the edited session range wide enough to include every recorded interruption.");
    return;
  }

  const durationMs = getSessionFocusMs(
    { startedAt, endedAt, pauses },
    endedAt
  );
  if (!Number.isFinite(durationMs) || durationMs < 0) {
    setFormFeedback("The edited timestamps do not produce a valid focused duration.");
    return;
  }

  existing.subject = subject;
  existing.startedAt = startedAt;
  existing.endedAt = endedAt;
  existing.pauses = pauses;
  existing.durationMs = durationMs;

  try {
    saveTimerData(latestData);
    closeSessionEditor();
    showHistoryFeedback("Session updated. Focus totals and universe progression have been recalculated.");
  } catch (error) {
    showHistoryError(error);
  }
}

function readPauseEditors() {
  const pauses = [...elements.pauseList.children].map((fieldset) => {
    const startedAt = parseLocalDateTime(
      fieldset.querySelector(".pause-start").value
    );
    const endedAt = parseLocalDateTime(
      fieldset.querySelector(".pause-end").value
    );
    return { startedAt, endedAt };
  });

  return pauses.every(
    (pause) => Number.isFinite(pause.startedAt) && Number.isFinite(pause.endedAt)
  )
    ? pauses.sort((first, second) => first.startedAt - second.startedAt)
    : null;
}

function arePausesValid(pauses, startedAt, endedAt) {
  let previousEnd = startedAt;
  for (const pause of pauses) {
    if (
      pause.startedAt < startedAt ||
      pause.endedAt > endedAt ||
      pause.startedAt >= pause.endedAt ||
      pause.startedAt < previousEnd
    ) {
      return false;
    }
    previousEnd = pause.endedAt;
  }
  return true;
}

function updateDurationPreview() {
  const startedAt = parseLocalDateTime(elements.startedAt.value);
  const endedAt = parseLocalDateTime(elements.endedAt.value);
  const pauses = readPauseEditors();
  if (
    !Number.isFinite(startedAt) ||
    !Number.isFinite(endedAt) ||
    startedAt > endedAt ||
    !pauses ||
    !arePausesValid(pauses, startedAt, endedAt)
  ) {
    elements.durationPreview.textContent = "Focused duration: check the session and pause times";
    return;
  }

  const durationMs = getSessionFocusMs({ startedAt, endedAt, pauses }, endedAt);
  elements.durationPreview.textContent =
    `Focused duration: ${formatDuration(durationMs)}`;
}

function deleteSession(session) {
  if (
    !window.confirm(
      `Delete the ${session.subject} session (${formatDuration(session.durationMs)})? This cannot be undone.`
    )
  ) {
    return;
  }

  try {
    const latestData = loadTimerData();
    const exists = latestData.completedSessions.some(
      (item) => item.id === session.id
    );
    if (!exists) {
      showHistoryFeedback("This session was already removed. History has been refreshed.");
      refreshHistory();
      return;
    }
    latestData.completedSessions = latestData.completedSessions.filter(
      (item) => item.id !== session.id
    );
    saveTimerData(latestData);
    showHistoryFeedback("Session deleted. Focus totals and universe progression have been recalculated.");
  } catch (error) {
    showHistoryError(error);
  }
}

function toLocalDateTimeValue(timestamp) {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return "";
  const part = (value, length = 2) => String(value).padStart(length, "0");
  return `${date.getFullYear()}-${part(date.getMonth() + 1)}-${part(date.getDate())}T${part(date.getHours())}:${part(date.getMinutes())}:${part(date.getSeconds())}.${part(date.getMilliseconds(), 3)}`;
}

function parseLocalDateTime(value) {
  if (typeof value !== "string" || value.length === 0) return NaN;
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : NaN;
}

function formatSessionPeriod(startedAt, endedAt) {
  const formatter = new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  return `${formatter.format(new Date(startedAt))} – ${formatter.format(new Date(endedAt))}`;
}

function formatDuration(durationMs) {
  const totalSeconds = Math.floor(Math.max(0, durationMs) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}

function setFormFeedback(message) {
  elements.formFeedback.textContent = message;
}

function showHistoryFeedback(message) {
  elements.feedback.textContent = message;
  elements.feedback.hidden = false;
}

function showHistoryError(error) {
  console.error(error);
  showHistoryFeedback(`${error.message} Saved records were preserved.`);
  setFormFeedback(error.message);
}

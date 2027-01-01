"use strict";

import { loadTimerData, saveTimerData } from "./storage.js";
import {
  getCompletedFocusMs,
  getFocusForRange,
  getSessionFocusMs,
  getStreakStats,
} from "./focus-stats.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_UPCOMING_MILESTONES = 3;

const elements = {
  todayTotal: document.querySelectorAll("[data-today-total]"),
  weekTotal: document.querySelector("[data-stat-week]"),
  lifetimeTotal: document.querySelector("[data-stat-lifetime]"),
  targetLabels: document.querySelectorAll("[data-daily-target]"),
  targetProgress: document.querySelector("[data-daily-progress]"),
  targetTrack: document.querySelector("[data-daily-progress-track]"),
  targetCaption: document.querySelector("[data-daily-progress-caption]"),
  currentStreak: document.getElementById("home-current-streak"),
  recentSessions: document.getElementById("recent-session-list"),
  dashboardFeedback: document.getElementById("dashboard-feedback"),
  settingsModal: document.getElementById("settings-modal"),
  targetForm: document.getElementById("daily-target-form"),
  targetInput: document.getElementById("daily-target-input"),
  deepFocusToggle: document.getElementById("deep-focus-toggle"),
  settingsFeedback: document.getElementById("settings-feedback"),
  addMilestoneButton: document.getElementById("add-milestone-button"),
  horizonList: document.getElementById("horizon-list"),
  horizonLimit: document.getElementById("horizon-limit"),
  milestoneModal: document.getElementById("milestone-modal"),
  milestoneForm: document.getElementById("milestone-form"),
  milestoneTitle: document.getElementById("milestone-title"),
  milestoneNameInput: document.getElementById("milestone-name-input"),
  milestoneDateInput: document.getElementById("milestone-date-input"),
  milestoneFeedback: document.getElementById("milestone-feedback"),
  closeMilestoneButton: document.getElementById("close-milestone-button"),
  cancelMilestoneButton: document.getElementById("cancel-milestone-button"),
};

let data = null;
let lastLocalDate = "";
let editingMilestoneId = null;
let milestoneReturnFocus = null;

export function initDashboard() {
  elements.targetForm.addEventListener("submit", saveDailyTarget);
  elements.addMilestoneButton.addEventListener("click", () => openMilestoneForm());
  elements.milestoneForm.addEventListener("submit", saveMilestone);
  elements.closeMilestoneButton.addEventListener("click", closeMilestoneForm);
  elements.cancelMilestoneButton.addEventListener("click", closeMilestoneForm);

  elements.milestoneModal.addEventListener("click", (event) => {
    if (event.target === elements.milestoneModal) closeMilestoneForm();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !elements.milestoneModal.hidden) {
      closeMilestoneForm();
    }
  });

  window.addEventListener("aether:timer-data-changed", refreshDashboard);
  window.addEventListener("storage", (event) => {
    if (event.key === "aether.timer.v1") refreshDashboard();
  });

  refreshDashboard();
  window.setInterval(refreshLiveStats, 1000);
}

function refreshDashboard() {
  try {
    data = loadTimerData();
    elements.targetInput.value = String(data.settings.dailyFocusTargetHours);
    elements.deepFocusToggle.checked = data.settings.deepFocusEnabled;
    renderLiveStats();
    renderRecentSessions();
    renderMilestones();
    elements.dashboardFeedback.hidden = true;
  } catch (error) {
    data = null;
    console.error(error);
    elements.currentStreak.textContent = "—";
    elements.dashboardFeedback.textContent =
      `${error.message} Dashboard data is unavailable; saved records were preserved.`;
    elements.dashboardFeedback.hidden = false;
  }
}

function refreshLiveStats() {
  if (!data) return;
  const todayKey = getLocalDateKey(Date.now());
  if (todayKey !== lastLocalDate) {
    refreshDashboard();
    return;
  }
  renderLiveStats();
}

function renderLiveStats() {
  const now = Date.now();
  const today = new Date(now);
  const todayKey = getLocalDateKey(now);
  lastLocalDate = todayKey;

  const todayFocusMs = getFocusForDate(data, today, now);
  const weekFocusMs = getFocusForWeek(data, today, now);
  const sessions = data.activeSession
    ? [...data.completedSessions, data.activeSession]
    : data.completedSessions;
  const lifetimeFocusMs =
    getCompletedFocusMs(data.completedSessions) +
    (data.activeSession ? getSessionFocusMs(data.activeSession, now) : 0);
  const targetHours = data.settings.dailyFocusTargetHours;
  const targetMs = targetHours * 60 * 60 * 1000;
  const targetPercent = Math.round((todayFocusMs / targetMs) * 100);
  const progressWidth = Math.min(100, targetPercent);

  elements.todayTotal.forEach((element) => {
    element.textContent = formatDuration(todayFocusMs);
  });
  elements.weekTotal.textContent = formatDuration(weekFocusMs);
  elements.lifetimeTotal.textContent = formatDuration(lifetimeFocusMs);
  elements.targetLabels.forEach((element) => {
    element.textContent = formatTarget(targetHours);
  });
  elements.targetProgress.style.width = `${progressWidth}%`;
  elements.targetTrack.setAttribute("aria-valuenow", String(progressWidth));
  elements.targetTrack.setAttribute(
    "aria-label",
    `${targetPercent}% of daily focus target`
  );
  elements.targetCaption.textContent =
    targetPercent > 100
      ? `${targetPercent}% of target · focus can continue`
      : `${targetPercent}% complete`;
  updateMilestoneGlow(todayFocusMs, targetMs);
  const currentStreak = getStreakStats(sessions, now).currentDays;
  elements.currentStreak.textContent =
    `${currentStreak} ${currentStreak === 1 ? "day" : "days"}`;
}

function updateMilestoneGlow(focusMs, targetMs) {
  const progress = Math.min(1, Math.max(0, focusMs / targetMs));
  elements.horizonList.style.setProperty(
    "--focus-glow-opacity",
    String(0.12 + progress * 0.48)
  );
  elements.horizonList.style.setProperty(
    "--focus-glow-radius",
    `${3 + progress * 8}px`
  );
}

function getFocusForWeek(timerData, today, now) {
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));

  let total = 0;
  for (let dayOffset = 0; dayOffset < 7; dayOffset += 1) {
    const date = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + dayOffset);
    total += getFocusForDate(timerData, date, now);
  }
  return total;
}

function getFocusForDate(timerData, date, now) {
  const dayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const dayEnd = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
  const sessions = timerData.activeSession
    ? [...timerData.completedSessions, timerData.activeSession]
    : timerData.completedSessions;

  return getFocusForRange(sessions, dayStart, dayEnd, now);
}

function renderRecentSessions() {
  const recent = [...data.completedSessions]
    .sort((first, second) => second.endedAt - first.endedAt)
    .slice(0, 3);
  elements.recentSessions.replaceChildren();

  if (recent.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "No completed sessions yet.";
    elements.recentSessions.appendChild(empty);
    return;
  }

  recent.forEach((session) => {
    const row = document.createElement("div");
    row.className = "recent-item";

    const info = document.createElement("div");
    info.className = "recent-session-info";
    const subject = document.createElement("strong");
    subject.textContent = session.subject;
    const date = document.createElement("span");
    date.textContent = formatSessionDate(session.endedAt);
    info.append(subject, date);

    const duration = document.createElement("strong");
    duration.className = "recent-duration";
    duration.textContent = formatDuration(session.durationMs);
    row.append(info, duration);
    elements.recentSessions.appendChild(row);
  });
}

function renderMilestones() {
  const todayKey = getLocalDateKey(Date.now());
  const upcoming = data.milestones
    .filter((milestone) => milestone.targetDate >= todayKey)
    .sort((first, second) => first.targetDate.localeCompare(second.targetDate));

  elements.horizonList.replaceChildren();
  elements.addMilestoneButton.disabled = upcoming.length >= MAX_UPCOMING_MILESTONES;
  elements.horizonLimit.hidden = upcoming.length < MAX_UPCOMING_MILESTONES;
  elements.horizonLimit.textContent = "Maximum of three upcoming milestones.";

  if (upcoming.length === 0) {
    const empty = document.createElement("div");
    empty.className = "horizon-empty";
    const symbol = document.createElement("strong");
    symbol.textContent = "—";
    const message = document.createElement("span");
    message.textContent = "No upcoming milestones";
    empty.append(symbol, message);
    elements.horizonList.appendChild(empty);
    return;
  }

  upcoming.forEach((milestone, index) => {
    const daysRemaining = getDaysRemaining(milestone.targetDate, todayKey);
    const row = document.createElement("div");
    row.className = `horizon-item${index === 0 ? " is-nearest" : ""}`;

    const info = document.createElement("div");
    info.className = "milestone-info";
    const name = document.createElement("strong");
    name.textContent = milestone.name;
    const date = document.createElement("span");
    date.textContent = formatMilestoneDate(milestone.targetDate);
    const trajectory = document.createElement("div");
    trajectory.className = "milestone-trajectory";
    trajectory.style.setProperty(
      "--trajectory-progress",
      `${(30 / (daysRemaining + 30)) * 100}%`
    );
    trajectory.setAttribute("aria-hidden", "true");
    info.append(name, date, trajectory);

    const countdown = document.createElement("div");
    countdown.className = "milestone-countdown";
    const days = document.createElement("strong");
    days.textContent = String(daysRemaining);
    const daysLabel = document.createElement("span");
    daysLabel.textContent = "days left";
    countdown.append(days, daysLabel);

    const actions = document.createElement("div");
    actions.className = "milestone-actions";
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "milestone-action";
    edit.textContent = "Edit";
    edit.setAttribute("aria-label", `Edit ${milestone.name}`);
    edit.addEventListener("click", () => openMilestoneForm(milestone, edit));

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "milestone-action";
    remove.textContent = "Delete";
    remove.setAttribute("aria-label", `Delete ${milestone.name}`);
    remove.addEventListener("click", () => deleteMilestone(milestone));
    actions.append(edit, remove);

    row.append(info, countdown, actions);
    elements.horizonList.appendChild(row);
  });
}

function saveDailyTarget(event) {
  event.preventDefault();
  const targetHours = Number(elements.targetInput.value);
  const quarterHours = targetHours * 4;
  if (
    !Number.isFinite(targetHours) ||
    targetHours <= 0 ||
    targetHours > 24 ||
    Math.abs(quarterHours - Math.round(quarterHours)) > 0.000001
  ) {
    elements.settingsFeedback.textContent =
      "Enter a target from 0.25 to 24 hours in 15-minute increments.";
    return;
  }

  try {
    const latestData = loadTimerData();
    latestData.settings = {
      ...latestData.settings,
      dailyFocusTargetHours: targetHours,
      deepFocusEnabled: elements.deepFocusToggle.checked,
    };
    saveTimerData(latestData);
    elements.settingsFeedback.textContent = "Daily focus target saved.";
  } catch (error) {
    reportDashboardError(error);
    elements.settingsFeedback.textContent = error.message;
  }
}

function openMilestoneForm(milestone = null, trigger = elements.addMilestoneButton) {
  editingMilestoneId = milestone?.id || null;
  milestoneReturnFocus = trigger;
  elements.milestoneForm.reset();
  elements.milestoneTitle.textContent = milestone ? "Edit milestone" : "Add a milestone";
  elements.milestoneNameInput.value = milestone?.name || "";
  elements.milestoneDateInput.min = getLocalDateKey(Date.now());
  elements.milestoneDateInput.value = milestone?.targetDate || "";
  elements.milestoneFeedback.textContent = "";
  elements.milestoneModal.hidden = false;
  elements.milestoneNameInput.focus();
}

function closeMilestoneForm() {
  elements.milestoneModal.hidden = true;
  if (milestoneReturnFocus?.isConnected && !milestoneReturnFocus.disabled) {
    milestoneReturnFocus.focus();
  } else if (!elements.addMilestoneButton.disabled) {
    elements.addMilestoneButton.focus();
  } else {
    elements.horizonList.querySelector("button")?.focus();
  }
}

function saveMilestone(event) {
  event.preventDefault();
  const name = elements.milestoneNameInput.value.trim();
  const targetDate = elements.milestoneDateInput.value;
  const todayKey = getLocalDateKey(Date.now());
  if (!name || name.length > 60 || !isValidDateOnly(targetDate) || targetDate < todayKey) {
    elements.milestoneFeedback.textContent =
      "Enter a milestone name and a valid date that is today or later.";
    return;
  }

  try {
    const latestData = loadTimerData();
    if (editingMilestoneId) {
      const existing = latestData.milestones.find(
        (milestone) => milestone.id === editingMilestoneId
      );
      if (!existing) {
        elements.milestoneFeedback.textContent =
          "This milestone no longer exists. Your other data was left unchanged.";
        return;
      }
      existing.name = name;
      existing.targetDate = targetDate;
    } else {
      const upcomingCount = latestData.milestones.filter(
        (milestone) => milestone.targetDate >= todayKey
      ).length;
      if (upcomingCount >= MAX_UPCOMING_MILESTONES) {
        elements.milestoneFeedback.textContent =
          "You can have up to three upcoming milestones. Edit or remove one first.";
        return;
      }
      latestData.milestones.push({
        id: createMilestoneId(),
        name,
        targetDate,
      });
    }

    saveTimerData(latestData);
    closeMilestoneForm();
    setDashboardMessage("Milestone saved.");
  } catch (error) {
    console.error(error);
    elements.milestoneFeedback.textContent = error.message;
  }
}

function deleteMilestone(milestone) {
  if (!window.confirm(`Delete the milestone "${milestone.name}"?`)) return;

  try {
    const latestData = loadTimerData();
    latestData.milestones = latestData.milestones.filter(
      (item) => item.id !== milestone.id
    );
    saveTimerData(latestData);
    setDashboardMessage("Milestone deleted.");
  } catch (error) {
    reportDashboardError(error);
  }
}

function getDaysRemaining(targetDate, todayDate) {
  const [year, month, day] = targetDate.split("-").map(Number);
  const [todayYear, todayMonth, todayDay] = todayDate.split("-").map(Number);
  const targetDayNumber = Date.UTC(year, month - 1, day) / DAY_MS;
  const todayDayNumber = Date.UTC(todayYear, todayMonth - 1, todayDay) / DAY_MS;
  return Math.max(0, targetDayNumber - todayDayNumber);
}

function getLocalDateKey(timestamp) {
  const date = new Date(timestamp);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function formatMilestoneDate(dateString) {
  const [year, month, day] = dateString.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(year, month - 1, day, 12));
}

function formatSessionDate(timestamp) {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function formatDuration(durationMs) {
  const totalMinutes = Math.floor(Math.max(0, durationMs) / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h ${String(minutes).padStart(2, "0")}m`;
}

function formatTarget(hours) {
  return `${String(hours)}h`;
}

function isValidDateOnly(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function createMilestoneId() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function setDashboardMessage(message) {
  elements.dashboardFeedback.textContent = message;
  elements.dashboardFeedback.hidden = false;
}

function reportDashboardError(error) {
  console.error(error);
  setDashboardMessage(`${error.message} Saved data was preserved.`);
}

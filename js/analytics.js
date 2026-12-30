"use strict";

import { loadTimerData } from "./storage.js";
import {
  getCompletedFocusMs,
  getFocusForRange,
  getSessionFocusInRange,
  getStreakStats,
} from "./focus-stats.js";

const SUBJECTS = ["Physics", "Chemistry", "Biology", "Mathematics"];
const HOURS_IN_MS = 60 * 60 * 1000;
const ACHIEVEMENTS = [
  { id: "first-session", title: "First Session", metric: "sessions", target: 1 },
  { id: "ten-sessions", title: "Ten Sessions", metric: "sessions", target: 10 },
  { id: "fifty-sessions", title: "Fifty Sessions", metric: "sessions", target: 50 },
  { id: "hundred-sessions", title: "Hundred Sessions", metric: "sessions", target: 100 },
  { id: "first-hour", title: "First Hour", metric: "hours", target: 1 },
  { id: "first-light", title: "First Light", metric: "hours", target: 5 },
  { id: "constellations", title: "Constellations", metric: "hours", target: 20 },
  { id: "nebula", title: "Nebula", metric: "hours", target: 50 },
  { id: "solar-systems", title: "Solar Systems", metric: "hours", target: 100 },
  { id: "galaxy", title: "Galaxy", metric: "hours", target: 200 },
];

const elements = {
  dailyTime: document.getElementById("analytics-daily-time"),
  dailyCount: document.getElementById("analytics-daily-count"),
  weeklyTime: document.getElementById("analytics-weekly-time"),
  weeklyCount: document.getElementById("analytics-weekly-count"),
  monthlyTime: document.getElementById("analytics-monthly-time"),
  monthlyCount: document.getElementById("analytics-monthly-count"),
  weeklyChart: document.getElementById("analytics-weekly-chart"),
  currentStreak: document.getElementById("analytics-current-streak"),
  bestStreak: document.getElementById("analytics-best-streak"),
  streakCaption: document.getElementById("analytics-streak-caption"),
  subjectBreakdown: document.getElementById("analytics-subject-breakdown"),
  achievementTotal: document.getElementById("achievement-total"),
  achievementGrid: document.getElementById("achievement-grid"),
  feedback: document.getElementById("analytics-feedback"),
};

export function initAnalytics() {
  window.addEventListener("aether:timer-data-changed", refreshAnalytics);
  window.addEventListener("storage", (event) => {
    if (event.key === "aether.timer.v1") refreshAnalytics();
  });
  window.addEventListener("focus", refreshAnalytics);
  window.addEventListener("pageshow", refreshAnalytics);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refreshAnalytics();
  });

  refreshAnalytics();
  window.setInterval(refreshAnalytics, 5000);
}

function refreshAnalytics() {
  try {
    const data = loadTimerData();
    const sessions = data.activeSession
      ? [...data.completedSessions, data.activeSession]
      : data.completedSessions;
    const now = Date.now();
    const ranges = getCurrentRanges(now);

    renderMetric(
      elements.dailyTime,
      elements.dailyCount,
      sessions,
      ranges.today,
      now
    );
    renderMetric(
      elements.weeklyTime,
      elements.weeklyCount,
      sessions,
      ranges.week,
      now
    );
    renderMetric(
      elements.monthlyTime,
      elements.monthlyCount,
      sessions,
      ranges.month,
      now
    );
    renderWeeklyChart(sessions, now);
    renderStreak(getStreakStats(sessions, now));
    renderSubjectBreakdown(sessions, ranges.month, now);
    renderAchievements(data.completedSessions);
    elements.feedback.hidden = true;
  } catch (error) {
    console.error(error);
    elements.feedback.textContent =
      `${error.message} Analytics are unavailable; saved records were preserved.`;
    elements.feedback.hidden = false;
  }
}

function getCurrentRanges(now) {
  const today = new Date(now);
  const todayStart = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  );
  const tomorrow = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() + 1
  );
  const monday = new Date(todayStart);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const nextMonday = new Date(monday);
  nextMonday.setDate(nextMonday.getDate() + 7);
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const nextMonth = new Date(today.getFullYear(), today.getMonth() + 1, 1);

  return {
    today: { start: todayStart.getTime(), end: tomorrow.getTime() },
    week: { start: monday.getTime(), end: nextMonday.getTime() },
    month: { start: monthStart.getTime(), end: nextMonth.getTime() },
  };
}

function renderMetric(timeElement, countElement, sessions, range, now) {
  const total = getFocusForRange(sessions, range.start, range.end, now);
  const count = sessions.filter(
    (session) =>
      getSessionFocusInRange(session, range.start, range.end, now) > 0
  ).length;

  timeElement.textContent = formatDuration(total);
  countElement.textContent = `${count} ${count === 1 ? "session" : "sessions"}`;
}

function renderWeeklyChart(sessions, now) {
  const today = new Date(now);
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() - 6 + index
    );
    const nextDate = new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate() + 1
    );
    const range = { start: date.getTime(), end: nextDate.getTime() };
    return {
      date,
      focusMs: getFocusForRange(sessions, range.start, range.end, now),
    };
  });
  const maximum = Math.max(1, ...days.map((day) => day.focusMs));
  const dateLabels = [];

  elements.weeklyChart.replaceChildren();
  days.forEach(({ date, focusMs }) => {
    const label = new Intl.DateTimeFormat(undefined, {
      weekday: "short",
    }).format(date);
    const fullDate = new Intl.DateTimeFormat(undefined, {
      month: "long",
      day: "numeric",
    }).format(date);
    dateLabels.push(`${fullDate}: ${formatDuration(focusMs)}`);

    const column = document.createElement("div");
    column.className = "analytics-chart-column";
    column.title = `${fullDate}: ${formatDuration(focusMs)}`;

    const value = document.createElement("span");
    value.className = "analytics-chart-value";
    value.textContent = formatCompactDuration(focusMs);

    const track = document.createElement("div");
    track.className = "analytics-chart-track";
    const bar = document.createElement("div");
    bar.className = "analytics-chart-bar";
    const height = focusMs > 0 ? Math.max(5, (focusMs / maximum) * 100) : 0;
    bar.style.height = `${height}%`;
    track.appendChild(bar);

    const dayLabel = document.createElement("span");
    dayLabel.className = "analytics-chart-label";
    dayLabel.textContent = label;
    column.append(value, track, dayLabel);
    elements.weeklyChart.appendChild(column);
  });
  elements.weeklyChart.setAttribute(
    "aria-label",
    `Daily focus for the last seven days. ${dateLabels.join(". ")}.`
  );
}

function renderStreak(streak) {
  elements.currentStreak.textContent = formatDays(streak.currentDays);
  elements.bestStreak.textContent = formatDays(streak.bestDays);
  elements.streakCaption.textContent =
    streak.currentDays > 0
      ? "A gentle reflection of your recent rhythm. Breaks are part of focusing."
      : "Whenever you’re ready, start again. There’s no pressure to keep a streak.";
}

function renderSubjectBreakdown(sessions, range, now) {
  const subjectTotals = SUBJECTS.map((subject) => ({
    subject,
    focusMs: sessions.reduce((total, session) => {
      if (session.subject !== subject) return total;
      return total + getSessionFocusInRange(session, range.start, range.end, now);
    }, 0),
  }));
  const maximum = Math.max(1, ...subjectTotals.map((item) => item.focusMs));

  elements.subjectBreakdown.replaceChildren();
  subjectTotals.forEach(({ subject, focusMs }) => {
    const row = document.createElement("div");
    row.className = "analytics-subject-row";

    const details = document.createElement("div");
    details.className = "analytics-subject-details";
    const name = document.createElement("strong");
    name.textContent = subject;
    const duration = document.createElement("span");
    duration.textContent = formatDuration(focusMs);
    details.append(name, duration);

    const track = document.createElement("div");
    track.className = "analytics-subject-track";
    const bar = document.createElement("div");
    bar.className = "analytics-subject-bar";
    bar.style.width = `${Math.round((focusMs / maximum) * 100)}%`;
    track.appendChild(bar);

    row.append(details, track);
    elements.subjectBreakdown.appendChild(row);
  });
}

function renderAchievements(completedSessions) {
  const completedHours = getCompletedFocusMs(completedSessions) / HOURS_IN_MS;
  const metrics = {
    sessions: completedSessions.length,
    hours: completedHours,
  };
  const unlockedCount = ACHIEVEMENTS.filter(
    (achievement) => metrics[achievement.metric] >= achievement.target
  ).length;

  elements.achievementTotal.textContent =
    `${unlockedCount} of ${ACHIEVEMENTS.length} unlocked`;
  elements.achievementGrid.replaceChildren();

  ACHIEVEMENTS.forEach((achievement) => {
    const current = metrics[achievement.metric];
    const progress = Math.min(1, current / achievement.target);
    const isUnlocked = progress >= 1;
    const isSessionAchievement = achievement.metric === "sessions";
    const currentLabel = isSessionAchievement
      ? String(Math.floor(current))
      : formatAchievementHours(current);
    const targetLabel = isSessionAchievement
      ? String(achievement.target)
      : formatAchievementHours(achievement.target);

    const card = document.createElement("article");
    card.className = `achievement-card${isUnlocked ? " is-unlocked" : ""}`;

    const symbol = document.createElement("span");
    symbol.className = "achievement-symbol";
    symbol.setAttribute("aria-hidden", "true");
    symbol.textContent = isUnlocked ? "✦" : "·";

    const heading = document.createElement("div");
    heading.className = "achievement-heading";
    const title = document.createElement("h3");
    title.textContent = achievement.title;
    const status = document.createElement("span");
    status.className = "achievement-status";
    status.textContent = isUnlocked ? "Unlocked" : "In progress";
    heading.append(title, status);

    const description = document.createElement("p");
    description.className = "achievement-description";
    description.textContent = isSessionAchievement
      ? `Complete ${achievement.target} ${achievement.target === 1 ? "session" : "sessions"}.`
      : `Accumulate ${targetLabel} of focus time.`;

    const track = document.createElement("div");
    track.className = "achievement-progress-track";
    track.setAttribute("role", "progressbar");
    track.setAttribute("aria-label", `${achievement.title} progress`);
    track.setAttribute("aria-valuemin", "0");
    track.setAttribute("aria-valuemax", "100");
    track.setAttribute("aria-valuenow", String(Math.round(progress * 100)));
    const fill = document.createElement("div");
    fill.className = "achievement-progress-fill";
    fill.style.width = `${progress * 100}%`;
    track.appendChild(fill);

    const progressLabel = document.createElement("span");
    progressLabel.className = "achievement-progress-label";
    progressLabel.textContent = isSessionAchievement
      ? `${currentLabel} / ${targetLabel} ${achievement.target === 1 ? "session" : "sessions"}`
      : `${currentLabel} / ${targetLabel} of focus`;

    card.append(symbol, heading, description, track, progressLabel);
    elements.achievementGrid.appendChild(card);
  });
}

function formatAchievementHours(hours) {
  const totalMinutes = Math.floor(hours * 60);
  const wholeHours = Math.floor(totalMinutes / 60);
  const remainingMinutes = totalMinutes % 60;
  if (remainingMinutes === 0) return `${wholeHours}h`;
  if (wholeHours === 0) return `${remainingMinutes}m`;
  return `${wholeHours}h ${remainingMinutes}m`;
}

function formatDuration(durationMs) {
  const totalMinutes = Math.floor(Math.max(0, durationMs) / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h ${String(minutes).padStart(2, "0")}m`;
}

function formatCompactDuration(durationMs) {
  const totalMinutes = Math.floor(Math.max(0, durationMs) / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}h` : `${minutes}m`;
}

function formatDays(days) {
  return `${days} ${days === 1 ? "day" : "days"}`;
}

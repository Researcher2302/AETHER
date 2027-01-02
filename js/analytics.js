"use strict";

import { loadTimerData } from "./storage.js";
import {
  getCompletedFocusMs,
  getFocusForRange,
  getSessionFocusInRange,
  getSessionFocusMs,
  getSessionIntervals,
  getStreakStats,
} from "./focus-stats.js";
import { UNIVERSE_STAGES } from "./universe-catalog.js";

const SUBJECTS = ["Physics", "Chemistry", "Biology", "Mathematics"];
const SUBJECT_COLORS = {
  Physics: { color: "#38bdf8", rgb: "56, 189, 248" },
  Chemistry: { color: "#34d399", rgb: "52, 211, 153" },
  Biology: { color: "#a78bfa", rgb: "167, 139, 250" },
  Mathematics: { color: "#fbbf24", rgb: "251, 191, 36" },
};
const HOURS_IN_MS = 60 * 60 * 1000;
const MONTH_FORMATTER = new Intl.DateTimeFormat(undefined, { month: "long" });
const SESSION_ACHIEVEMENTS = [
  { id: "first-session", title: "First Session", metric: "sessions", target: 1 },
  { id: "ten-sessions", title: "Ten Sessions", metric: "sessions", target: 10 },
  { id: "fifty-sessions", title: "Fifty Sessions", metric: "sessions", target: 50 },
  { id: "hundred-sessions", title: "Hundred Sessions", metric: "sessions", target: 100 },
];
const UNIVERSE_ACHIEVEMENTS = UNIVERSE_STAGES.flatMap((stage) => {
  const collectionNames = stage.collectibles.map((item) => item.name);
  const stageDescription = stage.startHours === 0
    ? `Begin a focused session to form ${stage.name}.`
    : `Reach ${formatAchievementHours(stage.startHours)} of focus to form ${stage.name}` +
      (collectionNames.length
        ? ` and discover ${formatAchievementList(collectionNames)}.`
        : ".");
  const stageAchievement = {
    id: `universe-${stage.id}`,
    title: stage.name,
    metric: "hours",
    target: stage.startHours,
    requiresFocus: stage.startHours === 0,
    description: stageDescription,
  };
  const finalAchievement = stage.finalMilestone
    ? [{
        id: `universe-${stage.id}-final`,
        title: stage.finalMilestone.name,
        metric: "hours",
        target: stage.targetHours,
        description:
          `Reach ${formatAchievementHours(stage.targetHours)} of focus to complete ${stage.finalMilestone.name}.`,
      }]
    : [];
  return [stageAchievement, ...finalAchievement];
});
const ACHIEVEMENTS = [...SESSION_ACHIEVEMENTS, ...UNIVERSE_ACHIEVEMENTS];

const elements = {
  view: document.getElementById("analytics-view"),
  dailyTime: document.getElementById("analytics-daily-time"),
  dailyCount: document.getElementById("analytics-daily-count"),
  weeklyTime: document.getElementById("analytics-weekly-time"),
  weeklyCount: document.getElementById("analytics-weekly-count"),
  monthlyTime: document.getElementById("analytics-monthly-time"),
  monthlyCount: document.getElementById("analytics-monthly-count"),
  weeklyChart: document.getElementById("analytics-weekly-chart"),
  dailyTargetLabel: document.getElementById("analytics-daily-target-label"),
  currentStreak: document.getElementById("analytics-current-streak"),
  bestStreak: document.getElementById("analytics-best-streak"),
  streakCaption: document.getElementById("analytics-streak-caption"),
  subjectBreakdown: document.getElementById("analytics-subject-breakdown"),
  achievementTotal: document.getElementById("achievement-total"),
  achievementGrid: document.getElementById("achievement-grid"),
  feedback: document.getElementById("analytics-feedback"),
  yearlyMonthGrid: document.getElementById("analytics-yearly-month-grid"),
  yearlyPreviousYear: document.getElementById("analytics-previous-year"),
  yearlyNextYear: document.getElementById("analytics-next-year"),
  yearlyYearSelect: document.getElementById("analytics-year-select"),
  yearlyWeekBreakdown: document.getElementById("analytics-yearly-week-breakdown"),
  yearlyWeekTitle: document.getElementById("analytics-yearly-week-title"),
  yearlyWeekGrid: document.getElementById("analytics-yearly-week-grid"),
};
let selectedYear = new Date().getFullYear();
let selectedMonth = null;
let selectedDayKey = null;
let entranceTimeout = null;

export function initAnalytics() {
  elements.weeklyChart.addEventListener("click", handleWeeklyChartClick);
  elements.yearlyPreviousYear.addEventListener("click", () => changeYear(-1));
  elements.yearlyNextYear.addEventListener("click", () => changeYear(1));
  elements.yearlyYearSelect.addEventListener("change", () => {
    const year = Number(elements.yearlyYearSelect.value);
    if (!Number.isInteger(year)) return;
    selectedYear = year;
    refreshAnalytics();
  });
  elements.yearlyMonthGrid.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const tile = event.target.closest("button[data-month]");
    if (!tile || !elements.yearlyMonthGrid.contains(tile)) return;
    const month = Number(tile.dataset.month);
    if (!Number.isInteger(month) || month < 0 || month > 11) return;
    selectedMonth = selectedMonth === month ? null : month;
    refreshAnalytics();
  });

  let analyticsWasActive =
    !elements.view.hidden && elements.view.classList.contains("is-active");
  const activeViewObserver = new MutationObserver(() => {
    const analyticsIsActive =
      !elements.view.hidden && elements.view.classList.contains("is-active");
    if (analyticsIsActive === analyticsWasActive) return;
    analyticsWasActive = analyticsIsActive;
    if (analyticsIsActive) {
      refreshAnalytics();
      animateAnalyticsEntrance();
    }
  });
  activeViewObserver.observe(elements.view, {
    attributes: true,
    attributeFilter: ["class", "hidden"],
  });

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
  if (analyticsWasActive) animateAnalyticsEntrance();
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
    renderWeeklyChart(sessions, now, data.settings.dailyFocusTargetHours);
    renderStreak(getStreakStats(sessions, now));
    renderSubjectBreakdown(sessions, ranges.month, now);
    renderYearlyOverview(sessions, selectedYear, now);
    renderAchievements(data, now);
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

  return {
    today: { start: todayStart.getTime(), end: tomorrow.getTime() },
    week: { start: monday.getTime(), end: nextMonday.getTime() },
    month: { start: monthStart.getTime(), end: tomorrow.getTime() },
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

function renderWeeklyChart(sessions, now, dailyTargetHours) {
  const focusedDate = elements.weeklyChart.contains(document.activeElement)
    ? document.activeElement.dataset.date
    : null;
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
    const subjectTotals = getSubjectTotals(sessions, range, now);
    const focusMs = subjectTotals.reduce((total, item) => total + item.focusMs, 0);
    return { date, focusMs, subjectTotals };
  });
  const targetMs = dailyTargetHours * HOURS_IN_MS;
  const maximum = Math.max(
    HOURS_IN_MS,
    targetMs,
    ...days.map((day) => day.focusMs)
  ) * 1.08;
  const dateLabels = [];
  const plot = document.createElement("div");
  plot.className = "analytics-chart-plot";
  plot.setAttribute("role", "group");
  plot.setAttribute("aria-label", "Daily subject totals");

  const targetLine = document.createElement("span");
  targetLine.className = "analytics-chart-target-line";
  targetLine.setAttribute("aria-hidden", "true");
  const targetRatio = targetMs / maximum;
  targetLine.style.top = `${20 + (1 - targetRatio) * 128}px`;
  elements.dailyTargetLabel.textContent = `Target · ${formatDuration(targetMs)}`;
  plot.appendChild(targetLine);

  elements.weeklyChart.replaceChildren();
  days.forEach(({ date, focusMs, subjectTotals }, dayIndex) => {
    const label = new Intl.DateTimeFormat(undefined, {
      weekday: "short",
    }).format(date);
    const fullDate = new Intl.DateTimeFormat(undefined, {
      month: "long",
      day: "numeric",
    }).format(date);
    dateLabels.push(`${fullDate}: ${formatDuration(focusMs)}`);

    const column = document.createElement("button");
    column.className = "analytics-chart-column";
    column.type = "button";
    column.dataset.date = getLocalDateKey(date);
    column.style.setProperty("--column-index", String(dayIndex));
    column.style.setProperty("--column-delay", `${dayIndex * 35}ms`);
    column.setAttribute("aria-pressed", String(selectedDayKey === column.dataset.date));
    column.classList.toggle("is-selected", selectedDayKey === column.dataset.date);
    column.setAttribute(
      "aria-label",
      `${fullDate}: ${formatDuration(focusMs)} focus. ${formatSubjectSummary(subjectTotals)}`
    );

    const value = document.createElement("span");
    value.className = "analytics-chart-value";
    value.textContent = formatCompactDuration(focusMs);

    const track = document.createElement("div");
    track.className = "analytics-chart-track";
    track.setAttribute("aria-hidden", "true");
    subjectTotals.forEach(({ subject, focusMs: subjectFocusMs }, subjectIndex) => {
      if (subjectFocusMs <= 0) return;
      const segment = document.createElement("span");
      segment.className = "analytics-chart-segment";
      segment.style.height = `${(subjectFocusMs / maximum) * 100}%`;
      segment.style.setProperty("--subject-color", SUBJECT_COLORS[subject].color);
      segment.style.setProperty("--subject-rgb", SUBJECT_COLORS[subject].rgb);
      segment.style.setProperty(
        "--segment-delay",
        `${dayIndex * 35 + subjectIndex * 45}ms`
      );
      track.appendChild(segment);
    });

    const dayLabel = document.createElement("span");
    dayLabel.className = "analytics-chart-label";
    dayLabel.textContent = label;
    const tooltip = createAnalyticsTooltip(fullDate, focusMs, subjectTotals);
    column.append(value, track, dayLabel, tooltip);
    plot.appendChild(column);
  });

  const legend = document.createElement("div");
  legend.className = "analytics-chart-legend";
  legend.setAttribute("role", "list");
  legend.setAttribute("aria-label", "Subject colors");
  SUBJECTS.forEach((subject) => {
    const item = document.createElement("span");
    item.className = "analytics-chart-legend-item";
    item.setAttribute("role", "listitem");
    item.style.setProperty("--subject-color", SUBJECT_COLORS[subject].color);
    item.textContent = subject;
    legend.appendChild(item);
  });
  elements.weeklyChart.append(plot, legend);
  elements.weeklyChart.setAttribute(
    "aria-label",
    `Daily focus for the last seven days. Dashed line marks the ${formatDuration(targetMs)} daily target. ${dateLabels.join(". ")}.`
  );
  if (focusedDate) {
    elements.weeklyChart.querySelector(`[data-date="${focusedDate}"]`)?.focus({
      preventScroll: true,
    });
  }
}

function handleWeeklyChartClick(event) {
  if (!(event.target instanceof Element)) return;
  const column = event.target.closest(".analytics-chart-column");
  if (!column || !elements.weeklyChart.contains(column)) return;

  selectedDayKey = selectedDayKey === column.dataset.date ? null : column.dataset.date;
  elements.weeklyChart.querySelectorAll(".analytics-chart-column").forEach((item) => {
    const isSelected = item.dataset.date === selectedDayKey;
    item.classList.toggle("is-selected", isSelected);
    item.setAttribute("aria-pressed", String(isSelected));
  });
}

function getLocalDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;
}

function getSubjectTotals(sessions, range, now) {
  return SUBJECTS.map((subject) => ({
    subject,
    focusMs: sessions.reduce((total, session) => {
      if (session.subject !== subject) return total;
      return total + getSessionFocusInRange(session, range.start, range.end, now);
    }, 0),
  }));
}

function formatSubjectSummary(subjectTotals) {
  return subjectTotals
    .map(({ subject, focusMs }) => `${subject} ${formatDuration(focusMs)}`)
    .join(", ");
}

function createAnalyticsTooltip(title, focusMs, subjectTotals) {
  const tooltip = document.createElement("span");
  tooltip.className = "analytics-chart-tooltip";
  tooltip.setAttribute("aria-hidden", "true");
  updateAnalyticsTooltip(tooltip, title, focusMs, subjectTotals);
  return tooltip;
}

function updateAnalyticsTooltip(tooltip, title, focusMs, subjectTotals) {
  tooltip.replaceChildren();
  const heading = document.createElement("span");
  heading.className = "analytics-chart-tooltip-heading";
  heading.textContent = title;
  const total = document.createElement("strong");
  total.className = "analytics-chart-tooltip-total";
  total.textContent = `${formatDuration(focusMs)} focus`;
  const breakdown = document.createElement("span");
  breakdown.className = "analytics-chart-tooltip-breakdown";

  subjectTotals.forEach(({ subject, focusMs: subjectFocusMs }) => {
    const item = document.createElement("span");
    item.className = "analytics-chart-tooltip-subject";
    item.style.setProperty("--subject-color", SUBJECT_COLORS[subject].color);
    const name = document.createElement("span");
    name.textContent = subject;
    const duration = document.createElement("strong");
    duration.textContent = formatDuration(subjectFocusMs);
    item.append(name, duration);
    breakdown.appendChild(item);
  });

  tooltip.append(heading, total, breakdown);
}

function animateAnalyticsEntrance() {
  if (elements.view.hidden) return;
  window.clearTimeout(entranceTimeout);
  elements.view.classList.remove("is-entering");
  void elements.view.offsetWidth;
  elements.view.classList.add("is-entering");
  entranceTimeout = window.setTimeout(() => {
    elements.view.classList.remove("is-entering");
  }, 1200);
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
  const subjectTotals = getSubjectTotals(sessions, range, now);
  const totalFocusMs = subjectTotals.reduce((total, item) => total + item.focusMs, 0);
  const radius = 68;

  elements.subjectBreakdown.replaceChildren();
  const layout = document.createElement("div");
  layout.className = "analytics-donut-layout";

  const donut = document.createElement("div");
  donut.className = "analytics-donut";
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 180 180");
  svg.setAttribute("role", "img");
  svg.setAttribute(
    "aria-label",
    `Monthly focus total ${formatDuration(totalFocusMs)}. ${formatSubjectSummary(subjectTotals)}.`
  );
  const ringTrack = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  ringTrack.setAttribute("class", "analytics-donut-track");
  ringTrack.setAttribute("cx", "90");
  ringTrack.setAttribute("cy", "90");
  ringTrack.setAttribute("r", String(radius));
  ringTrack.setAttribute("pathLength", "100");
  svg.appendChild(ringTrack);

  let offset = 0;
  subjectTotals.forEach(({ subject, focusMs }, index) => {
    if (focusMs <= 0 || totalFocusMs <= 0) return;
    const percentage = (focusMs / totalFocusMs) * 100;
    const segment = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    segment.setAttribute("class", "analytics-donut-segment");
    segment.setAttribute("cx", "90");
    segment.setAttribute("cy", "90");
    segment.setAttribute("r", String(radius));
    segment.setAttribute("pathLength", "100");
    segment.setAttribute("stroke-linecap", "round");
    segment.style.setProperty("--segment-dasharray", `${percentage} ${100 - percentage}`);
    segment.style.setProperty("--segment-offset", String(-offset));
    segment.style.setProperty("--segment-index", String(index));
    segment.style.setProperty("--segment-delay", `${index * 80}ms`);
    segment.style.setProperty("--subject-color", SUBJECT_COLORS[subject].color);
    segment.style.setProperty("--subject-rgb", SUBJECT_COLORS[subject].rgb);
    svg.appendChild(segment);
    offset += percentage;
  });

  const center = document.createElement("div");
  center.className = "analytics-donut-center";
  const centerTotal = document.createElement("strong");
  centerTotal.textContent = formatDuration(totalFocusMs);
  const centerLabel = document.createElement("span");
  centerLabel.textContent = "this month";
  center.append(centerTotal, centerLabel);
  donut.append(svg, center);

  const list = document.createElement("div");
  list.className = "analytics-subject-list";
  list.setAttribute("role", "list");
  list.setAttribute("aria-label", "Monthly focus by subject");
  subjectTotals.forEach(({ subject, focusMs }, index) => {
    const row = document.createElement("div");
    row.className = "analytics-subject-row";
    row.style.setProperty("--subject-color", SUBJECT_COLORS[subject].color);
    row.style.setProperty("--subject-rgb", SUBJECT_COLORS[subject].rgb);
    row.setAttribute("role", "listitem");
    row.setAttribute(
      "aria-label",
      `${subject}: ${formatDuration(focusMs)}, ${
        totalFocusMs > 0 ? Math.round((focusMs / totalFocusMs) * 100) : 0
      } percent`
    );

    const details = document.createElement("div");
    details.className = "analytics-subject-details";
    const name = document.createElement("strong");
    name.className = "analytics-subject-name";
    name.textContent = subject;
    const duration = document.createElement("span");
    duration.textContent = formatDuration(focusMs);
    const percentage = document.createElement("span");
    percentage.className = "analytics-subject-percentage";
    percentage.textContent = `${
      totalFocusMs > 0 ? Math.round((focusMs / totalFocusMs) * 100) : 0
    }%`;
    details.append(name, duration, percentage);

    const track = document.createElement("div");
    track.className = "analytics-subject-track";
    track.setAttribute("role", "progressbar");
    track.setAttribute("aria-label", `${subject} share of monthly focus`);
    track.setAttribute("aria-valuemin", "0");
    track.setAttribute("aria-valuemax", "100");
    const percent = totalFocusMs > 0 ? (focusMs / totalFocusMs) * 100 : 0;
    track.setAttribute("aria-valuenow", String(Math.round(percent)));
    const bar = document.createElement("div");
    bar.className = "analytics-subject-bar";
    bar.style.width = `${percent}%`;
    bar.style.setProperty("--bar-index", String(index));
    bar.style.setProperty("--bar-delay", `${index * 70}ms`);
    track.appendChild(bar);

    row.append(details, track);
    list.appendChild(row);
  });
  layout.append(donut, list);
  elements.subjectBreakdown.appendChild(layout);
}

function renderYearlyOverview(sessions, year, now) {
  const monthlyFocus = getYearlyFocusByMonth(sessions, year, now);
  const maximumFocus = Math.max(0, ...monthlyFocus.map((month) => month.totalMs));
  const today = new Date(now);
  updateYearSelector(today.getFullYear());

  elements.yearlyMonthGrid.setAttribute(
    "aria-label",
    `Monthly focus totals for ${year}`
  );
  if (elements.yearlyMonthGrid.children.length !== 12) {
    elements.yearlyMonthGrid.replaceChildren(
      ...Array.from({ length: 12 }, (_, month) => createYearlyMonthTile(month))
    );
  }

  [...elements.yearlyMonthGrid.children].forEach((tile, month) => {
    const monthName = MONTH_FORMATTER.format(createLocalDate(year, month));
    const { totalMs: focusMs, subjectTotals } = monthlyFocus[month];
    const intensity = maximumFocus > 0 ? focusMs / maximumFocus : 0;
    const isCurrentMonth =
      year === today.getFullYear() && month === today.getMonth();

    tile.dataset.month = String(month);
    tile.classList.toggle("is-current-month", isCurrentMonth);
    tile.classList.toggle("is-selected-month", selectedMonth === month);
    tile.setAttribute("aria-pressed", String(selectedMonth === month));
    tile.setAttribute(
      "aria-label",
      `${monthName} ${year}: ${formatDuration(focusMs)} focus. ${formatSubjectSummary(subjectTotals)}.${isCurrentMonth ? " Current month." : ""} Select for weekly breakdown.`
    );
    tile.title = `${monthName} ${year} · ${formatDuration(focusMs)} focus`;
    tile.querySelector(".yearly-month-name").textContent = monthName;
    tile.querySelector(".yearly-month-duration").textContent = formatDuration(focusMs);
    tile.querySelector(".yearly-month-current").hidden = !isCurrentMonth;
    updateAnalyticsTooltip(
      tile.querySelector(".analytics-chart-tooltip"),
      `${monthName} ${year}`,
      focusMs,
      subjectTotals
    );
    tile.style.setProperty("--month-level", `${intensity * 100}%`);
    tile.style.setProperty("--month-glow", String(0.035 + intensity * 0.14));
    tile.style.setProperty("--month-selected-glow", String(0.085 + intensity * 0.14));
    tile.style.setProperty("--month-fill-opacity", String(0.18 + intensity * 0.7));
    tile.style.setProperty("--month-delay", `${month * 24}ms`);
  });

  renderYearlyWeekBreakdown(sessions, year, now);
}

function createYearlyMonthTile(month) {
  const tile = document.createElement("button");
  tile.className = "yearly-month-tile";
  tile.type = "button";
  tile.dataset.month = String(month);

  const heading = document.createElement("span");
  heading.className = "yearly-month-heading";
  const name = document.createElement("span");
  name.className = "yearly-month-name";
  const current = document.createElement("span");
  current.className = "yearly-month-current";
  current.textContent = "Current";
  current.hidden = true;
  heading.append(name, current);

  const duration = document.createElement("strong");
  duration.className = "yearly-month-duration";
  const label = document.createElement("span");
  label.className = "yearly-month-label";
  label.textContent = "focus";

  const intensityTrack = document.createElement("span");
  intensityTrack.className = "yearly-month-intensity";
  intensityTrack.setAttribute("aria-hidden", "true");
  const intensity = document.createElement("span");
  intensity.className = "yearly-month-intensity-fill";
  intensityTrack.appendChild(intensity);

  const tooltip = createAnalyticsTooltip(
    "",
    0,
    SUBJECTS.map((subject) => ({ subject, focusMs: 0 }))
  );
  tile.append(heading, duration, label, intensityTrack, tooltip);
  return tile;
}

function renderYearlyWeekBreakdown(sessions, year, now) {
  if (selectedMonth === null) {
    elements.yearlyWeekBreakdown.hidden = true;
    elements.yearlyWeekGrid.replaceChildren();
    return;
  }

  const daysInMonth = createLocalDate(year, selectedMonth + 1, 0).getDate();
  const weekCount = Math.ceil(daysInMonth / 7);
  elements.yearlyWeekTitle.textContent =
    `${MONTH_FORMATTER.format(createLocalDate(year, selectedMonth))} ${year}`;
  elements.yearlyWeekBreakdown.hidden = false;
  elements.yearlyWeekGrid.replaceChildren();

  for (let week = 0; week < weekCount; week += 1) {
    const firstDay = week * 7 + 1;
    const lastDay = Math.min(daysInMonth, firstDay + 6);
    const rangeStart = createLocalDate(year, selectedMonth, firstDay).getTime();
    const rangeEnd = createLocalDate(year, selectedMonth, lastDay + 1).getTime();
    const focusMs = getFocusForRange(
      sessions,
      rangeStart,
      Math.min(rangeEnd, now),
      now
    );

    const item = document.createElement("div");
    item.className = "yearly-week-item";
    item.setAttribute("role", "listitem");

    const heading = document.createElement("div");
    heading.className = "yearly-week-item-heading";
    const name = document.createElement("span");
    name.textContent = `Week ${week + 1}`;
    const dates = document.createElement("span");
    dates.textContent = `Days ${firstDay}–${lastDay}`;
    heading.append(name, dates);

    const duration = document.createElement("strong");
    duration.textContent = formatDuration(focusMs);
    item.setAttribute(
      "aria-label",
      `Week ${week + 1}, days ${firstDay} to ${lastDay}: ${formatDuration(focusMs)}`
    );
    item.append(heading, duration);
    elements.yearlyWeekGrid.appendChild(item);
  }
}

function getYearlyFocusByMonth(sessions, year, now) {
  const totals = Array.from({ length: 12 }, () => ({
    totalMs: 0,
    subjects: SUBJECTS.reduce((subjectTotals, subject) => {
      subjectTotals[subject] = 0;
      return subjectTotals;
    }, {}),
  }));
  const yearStart = createLocalDate(year, 0).getTime();
  const yearEnd = createLocalDate(year + 1, 0).getTime();

  sessions.forEach((session) => {
    getSessionIntervals(session, now).forEach((interval) => {
      let cursor = Math.max(interval.start, yearStart);
      const intervalEnd = Math.min(interval.end, yearEnd, now);
      while (cursor < intervalEnd) {
        const date = new Date(cursor);
        const nextMonth = createLocalDate(date.getFullYear(), date.getMonth() + 1).getTime();
        const segmentEnd = Math.min(intervalEnd, nextMonth);
        if (segmentEnd <= cursor) break;
        const month = totals[date.getMonth()];
        const focusMs = segmentEnd - cursor;
        month.totalMs += focusMs;
        if (Object.prototype.hasOwnProperty.call(month.subjects, session.subject)) {
          month.subjects[session.subject] += focusMs;
        }
        cursor = segmentEnd;
      }
    });
  });
  return totals.map((month) => ({
    totalMs: month.totalMs,
    subjectTotals: SUBJECTS.map((subject) => ({
      subject,
      focusMs: month.subjects[subject],
    })),
  }));
}

function createLocalDate(year, month, day = 1) {
  const date = new Date(0);
  date.setFullYear(year, month, day);
  date.setHours(0, 0, 0, 0);
  return date;
}

function updateYearSelector(currentYear) {
  const firstYear = Math.min(currentYear - 10, selectedYear);
  const lastYear = Math.max(currentYear + 1, selectedYear);
  const options = elements.yearlyYearSelect.options;
  if (
    options.length === 0 ||
    Number(options[0].value) !== firstYear ||
    Number(options[options.length - 1].value) !== lastYear
  ) {
    const yearOptions = document.createDocumentFragment();
    for (let year = firstYear; year <= lastYear; year += 1) {
      const option = document.createElement("option");
      option.value = String(year);
      option.textContent = String(year);
      yearOptions.appendChild(option);
    }
    elements.yearlyYearSelect.replaceChildren(yearOptions);
  }
  elements.yearlyYearSelect.value = String(selectedYear);
}

function changeYear(offset) {
  selectedYear = Math.max(1, Math.min(9999, selectedYear + offset));
  refreshAnalytics();
}

function renderAchievements(data, now) {
  const completedSessions = data.completedSessions;
  const activeFocusMs = data.activeSession
    ? getSessionFocusMs(data.activeSession, now)
    : 0;
  const metrics = {
    sessions: completedSessions.length,
    hours: (getCompletedFocusMs(completedSessions) + activeFocusMs) / HOURS_IN_MS,
  };
  const isUnlocked = (achievement) =>
    achievement.requiresFocus
      ? metrics.hours > 0
      : metrics[achievement.metric] >= achievement.target;
  const unlockedCount = ACHIEVEMENTS.filter(isUnlocked).length;

  elements.achievementTotal.textContent =
    `${unlockedCount} of ${ACHIEVEMENTS.length} unlocked`;
  elements.achievementGrid.replaceChildren();

  ACHIEVEMENTS.forEach((achievement) => {
    const current = metrics[achievement.metric];
    const progress = achievement.requiresFocus
      ? Math.min(1, current > 0 ? 1 : 0)
      : Math.min(1, current / achievement.target);
    const unlocked = isUnlocked(achievement);
    const isSessionAchievement = achievement.metric === "sessions";
    const currentLabel = isSessionAchievement
      ? String(Math.floor(current))
      : formatAchievementHours(current);
    const targetLabel = isSessionAchievement
      ? String(achievement.target)
      : formatAchievementHours(achievement.target);

    const card = document.createElement("article");
    card.className = `achievement-card${unlocked ? " is-unlocked" : ""}`;

    const symbol = document.createElement("span");
    symbol.className = "achievement-symbol";
    symbol.setAttribute("aria-hidden", "true");
    symbol.textContent = unlocked ? "✦" : "·";

    const heading = document.createElement("div");
    heading.className = "achievement-heading";
    const title = document.createElement("h3");
    title.textContent = achievement.title;
    const status = document.createElement("span");
    status.className = "achievement-status";
    status.textContent = unlocked ? "Unlocked" : "In progress";
    heading.append(title, status);

    const description = document.createElement("p");
    description.className = "achievement-description";
    description.textContent = achievement.description ||
      (isSessionAchievement
        ? `Complete ${achievement.target} ${achievement.target === 1 ? "session" : "sessions"}.`
        : `Accumulate ${targetLabel} of focus time.`);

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
    progressLabel.textContent = achievement.requiresFocus
      ? current > 0
        ? "First focus recorded"
        : "Starts with your first focus"
      : isSessionAchievement
        ? `${currentLabel} / ${targetLabel} ${achievement.target === 1 ? "session" : "sessions"}`
        : `${currentLabel} / ${targetLabel} of focus`;

    card.append(symbol, heading, description, track, progressLabel);
    elements.achievementGrid.appendChild(card);
  });
}

function formatAchievementList(items) {
  if (items.length < 2) return items[0] || "";
  if (items.length === 2) return items.join(" and ");
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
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

"use strict";

import { loadTimerData, saveTimerData } from "./storage.js";
import { getSessionIntervals } from "./focus-stats.js";

const HOURS_IN_MS = 60 * 60 * 1000;
const STAGES = [
  { id: "first-light", name: "First Light", startHours: 0 },
  { id: "star-formation", name: "Star Formation", startHours: 5 },
  { id: "constellations", name: "Constellations", startHours: 20 },
  { id: "nebula", name: "Nebula", startHours: 50 },
  { id: "solar-systems", name: "Solar Systems", startHours: 100 },
  { id: "galaxy", name: "Galaxy", startHours: 200 },
];

const COLLECTIBLES = [
  { name: "First Star", type: "Star", kind: "star", unlockStageId: "star-formation" },
  { name: "Binary Stars", type: "Star system", kind: "binary", unlockStageId: "constellations" },
  { name: "The Constellation", type: "Constellation", kind: "constellation", unlockStageId: "constellations" },
  { name: "Nebula Bloom", type: "Nebula", kind: "nebula", unlockStageId: "nebula" },
  { name: "Lunar Companion", type: "Moon", kind: "moon", unlockStageId: "solar-systems" },
  { name: "First Planet", type: "Planet", kind: "planet", unlockStageId: "solar-systems" },
  { name: "Ringed World", type: "Planet", kind: "ringed-planet", unlockStageId: "galaxy" },
  { name: "Spiral Galaxy", type: "Galaxy", kind: "galaxy", unlockStageId: "galaxy" },
];

const STAR_POSITIONS = [
  [15, 28, 2],
  [28, 70, 1.5],
  [36, 35, 2],
  [45, 62, 1.5],
  [54, 25, 2],
  [66, 39, 1.5],
  [78, 69, 2],
  [85, 32, 1.5],
  [22, 48, 1.5],
  [60, 76, 2],
  [72, 20, 1.5],
  [40, 82, 1.5],
];

const timelineElements = {
  list: document.getElementById("cosmic-timeline"),
  empty: document.getElementById("cosmic-timeline-empty"),
  feedback: document.getElementById("cosmic-timeline-feedback"),
};

const collectionElements = {
  total: document.getElementById("collection-total"),
  grid: document.getElementById("celestial-collection-grid"),
};

export function getUniverseProgress(totalFocusMs) {
  const safeTotalMs =
    Number.isFinite(totalFocusMs) && totalFocusMs > 0 ? totalFocusMs : 0;
  const totalFocusHours = safeTotalMs / HOURS_IN_MS;
  let stageIndex = 0;

  for (let index = 1; index < STAGES.length; index += 1) {
    if (totalFocusHours < STAGES[index].startHours) break;
    stageIndex = index;
  }

  const stage = STAGES[stageIndex];
  const nextStage = STAGES[stageIndex + 1] || null;
  const stageRangeHours = nextStage
    ? nextStage.startHours - stage.startHours
    : 0;
  const progress = nextStage
    ? Math.min(1, Math.max(0, (totalFocusHours - stage.startHours) / stageRangeHours))
    : 1;
  const visualProgress =
    totalFocusHours / (totalFocusHours + 20);

  return {
    totalFocusMs: safeTotalMs,
    totalFocusHours,
    stage,
    nextStage,
    progress,
    visualProgress,
    progressPercent: Math.round(progress * 100),
    hoursToNext: nextStage
      ? Math.max(0, nextStage.startHours - totalFocusHours)
      : 0,
  };
}

export function getLifetimeFocusMs(sessions) {
  if (!Array.isArray(sessions)) return 0;
  return sessions.reduce((total, session) => {
    const duration = session?.durationMs;
    return Number.isFinite(duration) && duration > 0 ? total + duration : total;
  }, 0);
}

export function initUniverse() {
  const scenes = [...document.querySelectorAll("[data-universe-visual]")];
  scenes.forEach(createScene);

  window.addEventListener("aether:timer-data-changed", renderUniverse);
  window.addEventListener("storage", (event) => {
    if (event.key === "aether.timer.v1") renderUniverse();
  });

  renderUniverse();
}

function renderUniverse() {
  try {
    let data = loadTimerData();
    const timeline = mergeTimeline(
      data.universeTimeline,
      createTimelineMilestones(data.completedSessions)
    );
    if (timeline.length > data.universeTimeline.length) {
      const nextData = { ...data, universeTimeline: timeline };
      try {
        saveTimerData(nextData);
        data = nextData;
        timelineElements.feedback.hidden = true;
      } catch (error) {
        reportTimelineError(error);
      }
    }

    const progress = getUniverseProgress(getLifetimeFocusMs(data.completedSessions));
    const lifetimeText = formatLifetime(progress.totalFocusMs);
    const caption = progress.nextStage
      ? `${formatHours(progress.totalFocusHours - progress.stage.startHours)}h of ${progress.nextStage.startHours - progress.stage.startHours}h to ${progress.nextStage.name}`
      : "All universe milestones reached.";

    document.querySelectorAll("[data-universe-stage-name]").forEach((element) => {
      element.textContent = progress.stage.name;
    });
    document.querySelectorAll("[data-universe-lifetime]").forEach((element) => {
      element.textContent = element.closest(".stage-details")
        ? `${lifetimeText} accumulated`
        : lifetimeText;
    });
    document.querySelectorAll("[data-universe-progress-caption]").forEach((element) => {
      element.textContent = caption;
    });
    document.querySelectorAll("[data-universe-progress]").forEach((element) => {
      element.style.width = `${progress.progressPercent}%`;
    });
    document.querySelectorAll("[data-universe-progress-track]").forEach((element) => {
      element.setAttribute("aria-valuenow", String(progress.progressPercent));
      element.setAttribute(
        "aria-label",
        progress.nextStage
          ? `Progress to ${progress.nextStage.name}`
          : "All universe milestones reached"
      );
    });

    document.querySelectorAll("[data-universe-visual]").forEach((scene) => {
      const visual = progress.visualProgress;
      const stageHours = progress.stage.startHours;
      const hasConstellations = stageHours >= 20;
      const hasNebula = stageHours >= 50;
      const hasSolarSystems = stageHours >= 100;
      scene.dataset.stage = progress.stage.id;
      scene.style.setProperty("--stage-progress", String(visual));
      scene.style.setProperty("--glow-opacity", String(0.35 + visual * 0.5));
      scene.style.setProperty("--star-opacity", String(0.35 + visual * 0.55));
      scene.style.setProperty("--core-scale", String(0.88 + visual * 0.22));
      scene.style.setProperty(
        "--constellation-opacity",
        String(hasConstellations ? 0.08 + visual * 0.52 : 0)
      );
      scene.style.setProperty(
        "--nebula-opacity",
        String(hasNebula ? 0.08 + visual * 0.25 : 0)
      );
      scene.style.setProperty("--nebula-scale", String(0.75 + visual * 0.2));
      scene.style.setProperty(
        "--orbit-opacity",
        String(hasSolarSystems ? 0.12 + visual * 0.45 : 0)
      );
      scene.style.setProperty("--orbit-scale", String(0.82 + visual * 0.16));
      scene.style.setProperty(
        "--planet-opacity",
        String(hasSolarSystems ? 0.12 + visual * 0.45 : 0)
      );
      scene.setAttribute(
        "aria-label",
        `${progress.stage.name} universe, ${lifetimeText} of lifetime focus`
      );
    });
    renderTimeline(data.universeTimeline);
    renderCollection(data.universeTimeline);
  } catch (error) {
    console.error(error);
    document.querySelectorAll("[data-universe-stage-name]").forEach((element) => {
      element.textContent = "Unavailable";
    });
    document.querySelectorAll("[data-universe-lifetime]").forEach((element) => {
      element.textContent = "—";
    });
    document.querySelectorAll("[data-universe-progress-caption]").forEach((element) => {
      element.textContent = "Saved focus data could not be loaded.";
    });
  }
}

function createTimelineMilestones(sessions) {
  const now = Date.now();
  const intervals = sessions
    .flatMap((session) =>
      Number.isFinite(session.durationMs) && session.durationMs > 0
        ? getSessionIntervals(session, now)
        : []
    )
    .filter(
      (interval) =>
        interval.end > interval.start &&
        Number.isFinite(new Date(interval.start).getTime()) &&
        Number.isFinite(new Date(interval.end).getTime())
    )
    .sort((first, second) => first.start - second.start);
  if (intervals.length === 0) return [];

  const milestones = [
    {
      stageId: STAGES[0].id,
      stageName: STAGES[0].name,
      reachedAt: intervals[0].start,
      focusHours: 0,
    },
  ];
  let accumulatedFocusMs = 0;
  let nextStageIndex = 1;

  intervals.forEach((interval) => {
    const intervalDuration = interval.end - interval.start;
    while (nextStageIndex < STAGES.length) {
      const stage = STAGES[nextStageIndex];
      const thresholdMs = stage.startHours * HOURS_IN_MS;
      if (accumulatedFocusMs + intervalDuration < thresholdMs) break;

      milestones.push({
        stageId: stage.id,
        stageName: stage.name,
        reachedAt: interval.start + thresholdMs - accumulatedFocusMs,
        focusHours: stage.startHours,
      });
      nextStageIndex += 1;
    }
    accumulatedFocusMs += intervalDuration;
  });

  return milestones;
}

function mergeTimeline(existingTimeline, generatedMilestones) {
  const stageIds = new Set(existingTimeline.map((entry) => entry.stageId));
  const merged = [...existingTimeline];
  generatedMilestones.forEach((milestone) => {
    if (stageIds.has(milestone.stageId)) return;
    merged.push(milestone);
    stageIds.add(milestone.stageId);
  });
  return merged.sort((first, second) => first.reachedAt - second.reachedAt);
}

function renderTimeline(entries) {
  const sortedEntries = [...entries].sort(
    (first, second) => first.reachedAt - second.reachedAt
  );
  timelineElements.list.replaceChildren();
  timelineElements.empty.hidden = sortedEntries.length > 0;

  sortedEntries.forEach((entry) => {
    const item = document.createElement("li");
    item.className = "cosmic-timeline-item";

    const marker = document.createElement("span");
    marker.className = "cosmic-timeline-marker";
    marker.setAttribute("aria-hidden", "true");

    const content = document.createElement("div");
    content.className = "cosmic-timeline-content";
    const heading = document.createElement("div");
    heading.className = "cosmic-timeline-heading";
    const title = document.createElement("h3");
    title.textContent = entry.stageName;
    const date = document.createElement("time");
    date.dateTime = new Date(entry.reachedAt).toISOString();
    date.textContent = formatTimelineDate(entry.reachedAt);
    heading.append(title, date);

    const description = document.createElement("p");
    description.textContent =
      entry.focusHours === 0
        ? "Your universe began with your first focused session."
        : `${formatHours(entry.focusHours)}h of lifetime focus reached.`;
    content.append(heading, description);
    item.append(marker, content);
    timelineElements.list.appendChild(item);
  });
}

function renderCollection(timeline) {
  const unlockedStages = new Set(timeline.map((entry) => entry.stageId));
  const collectedCount = COLLECTIBLES.filter((item) =>
    unlockedStages.has(item.unlockStageId)
  ).length;

  collectionElements.total.textContent =
    `${collectedCount} of ${COLLECTIBLES.length} collected`;
  collectionElements.grid.replaceChildren();

  COLLECTIBLES.forEach((item) => {
    const isCollected = unlockedStages.has(item.unlockStageId);
    const unlockStage = STAGES.find((stage) => stage.id === item.unlockStageId);
    const card = document.createElement("article");
    card.className = `celestial-card${isCollected ? " is-collected" : " is-locked"}`;

    const artwork = document.createElement("div");
    artwork.className = `celestial-art celestial-art-${item.kind}`;
    artwork.setAttribute("aria-hidden", "true");

    const details = document.createElement("div");
    details.className = "celestial-card-details";
    const heading = document.createElement("div");
    heading.className = "celestial-card-heading";
    const type = document.createElement("span");
    type.className = "eyebrow";
    type.textContent = item.type;
    const status = document.createElement("span");
    status.className = "celestial-card-status";
    status.textContent = isCollected ? "Collected" : "Locked";
    heading.append(type, status);

    const name = document.createElement("h3");
    name.textContent = item.name;
    const unlock = document.createElement("p");
    unlock.className = "celestial-card-unlock";
    unlock.textContent = `At ${unlockStage.startHours}h · ${unlockStage.name}`;

    details.append(heading, name, unlock);
    card.append(artwork, details);
    collectionElements.grid.appendChild(card);
  });
}

function formatTimelineDate(timestamp) {
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(timestamp));
}

function reportTimelineError(error) {
  console.error(error);
  timelineElements.feedback.textContent =
    `${error.message} New timeline milestones could not be saved; existing history was preserved.`;
  timelineElements.feedback.hidden = false;
}

function createScene(scene) {
  STAR_POSITIONS.forEach(([x, y, size]) => {
    const star = document.createElement("span");
    star.className = "cosmic-star";
    star.style.left = `${x}%`;
    star.style.top = `${y}%`;
    star.style.width = `${size}px`;
    star.style.height = `${size}px`;
    scene.appendChild(star);
  });

  const constellation = document.createElement("span");
  constellation.className = "cosmic-constellation";
  ["one", "two", "three"].forEach((line) => {
    const segment = document.createElement("span");
    segment.className = `cosmic-line cosmic-line-${line}`;
    constellation.appendChild(segment);
  });

  const nebula = document.createElement("span");
  nebula.className = "cosmic-nebula";
  const firstOrbit = document.createElement("span");
  firstOrbit.className = "cosmic-orbit";
  const secondOrbit = document.createElement("span");
  secondOrbit.className = "cosmic-orbit cosmic-orbit-two";
  const planet = document.createElement("span");
  planet.className = "cosmic-planet";
  const core = document.createElement("span");
  core.className = "cosmic-core";

  scene.append(constellation, nebula, firstOrbit, secondOrbit, planet, core);
}

function formatLifetime(durationMs) {
  const totalMinutes = Math.floor(durationMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h ${String(minutes).padStart(2, "0")}m`;
}

function formatHours(hours) {
  return String(Math.floor(hours * 10) / 10);
}

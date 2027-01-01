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

const SUBJECT_COLORS = {
  Physics: { hex: "#38bdf8", rgb: "56, 189, 248" },
  Chemistry: { hex: "#34d399", rgb: "52, 211, 153" },
  Biology: { hex: "#a78bfa", rgb: "167, 139, 250" },
  Mathematics: { hex: "#fbbf24", rgb: "251, 191, 36" },
};
const CONSTELLATION_POSITIONS = [
  [0.25, 0.48],
  [0.36, 0.35],
  [0.49, 0.43],
  [0.62, 0.31],
  [0.76, 0.47],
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

const timelineElements = {
  list: document.getElementById("cosmic-timeline"),
  empty: document.getElementById("cosmic-timeline-empty"),
  feedback: document.getElementById("cosmic-timeline-feedback"),
};

const collectionElements = {
  total: document.getElementById("collection-total"),
  grid: document.getElementById("celestial-collection-grid"),
};
const sceneRenderers = [];
const DUST_STARS = createDustStars();
let sceneResizeObserver = null;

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
  scenes.forEach((scene) => {
    const renderer = createScene(scene);
    sceneRenderers.push(renderer);
  });
  if (typeof ResizeObserver !== "undefined") {
    sceneResizeObserver = new ResizeObserver((entries) => {
      entries.forEach(({ target }) => {
        const renderer = sceneRenderers.find((item) => item.scene === target);
        if (renderer) drawScene(renderer);
      });
    });
    scenes.forEach((scene) => sceneResizeObserver.observe(scene));
  } else {
    window.addEventListener("resize", () => {
      sceneRenderers.forEach(drawScene);
    });
  }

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
      scene.dataset.stage = progress.stage.id;
      const stageIndex = STAGES.findIndex((stage) => stage.id === progress.stage.id);
      const richness =
        stageIndex === STAGES.length - 1
          ? 1
          : (stageIndex + progress.progress) / (STAGES.length - 1);
      const renderer = sceneRenderers.find((item) => item.scene === scene);
      if (renderer) {
        renderer.richness = richness;
        renderer.sessions = data.completedSessions;
        drawScene(renderer);
      }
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
  const canvas = document.createElement("canvas");
  canvas.className = "cosmic-scene-canvas";
  canvas.setAttribute("aria-hidden", "true");
  scene.replaceChildren(canvas);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("The universe visual could not be rendered.");

  return { scene, canvas, context, richness: 0, sessions: [] };
}

function drawScene(renderer) {
  const { scene, canvas, context, richness, sessions } = renderer;
  const { width, height } = scene.getBoundingClientRect();
  if (width <= 0 || height <= 0) return;

  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  const pixelWidth = Math.round(width * pixelRatio);
  const pixelHeight = Math.round(height * pixelRatio);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.clearRect(0, 0, width, height);

  drawNebula(context, width, height, richness);
  drawDust(context, width, height, richness);
  drawOrbits(context, width, height, richness);
  drawSessionConstellation(context, width, height, sessions, richness);
}

function drawNebula(context, width, height, richness) {
  const clouds = [
    { x: 0.27, y: 0.36, radius: 0.48, color: "57, 48, 142", alpha: 0.42 },
    { x: 0.67, y: 0.58, radius: 0.44, color: "17, 116, 158", alpha: 0.32 },
    { x: 0.53, y: 0.25, radius: 0.35, color: "118, 62, 174", alpha: 0.3 },
    { x: 0.83, y: 0.26, radius: 0.29, color: "39, 76, 158", alpha: 0.24 },
    { x: 0.44, y: 0.71, radius: 0.3, color: "27, 104, 155", alpha: 0.21 },
  ];
  const scale = Math.min(width, height);

  context.save();
  context.globalCompositeOperation = "lighter";
  clouds.forEach(({ x, y, radius, color, alpha }, index) => {
    const centerX = width * x;
    const centerY = height * y;
    const radiusX = scale * radius;
    const radiusY = scale * radius * (index % 2 === 0 ? 0.58 : 0.72);
    context.save();
    context.translate(centerX, centerY);
    context.rotate(index % 2 === 0 ? -0.22 : 0.31);
    context.scale(radiusX, radiusY);
    const gradient = context.createRadialGradient(0, 0, 0, 0, 0, 1);
    gradient.addColorStop(0, `rgba(${color}, ${alpha * (0.72 + richness * 0.42)})`);
    gradient.addColorStop(0.42, `rgba(${color}, ${alpha * (0.3 + richness * 0.4)})`);
    gradient.addColorStop(1, `rgba(${color}, 0)`);
    context.fillStyle = gradient;
    context.fillRect(-1, -1, 2, 2);
    context.restore();
  });
  context.restore();
}

function drawDust(context, width, height, richness) {
  const visibleCount = Math.round(68 + richness * (DUST_STARS.length - 68));
  DUST_STARS.slice(0, visibleCount).forEach((star) => {
    const x = star.x * width;
    const y = star.y * height;
    const radius = star.size * (0.85 + richness * 0.3);
    context.globalAlpha = star.alpha * (0.62 + richness * 0.32);
    context.fillStyle = star.tint;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
  });
  context.globalAlpha = 1;
}

function drawOrbits(context, width, height, richness) {
  const centerX = width * 0.5;
  const centerY = height * 0.53;
  const orbitOpacity = 0.035 + richness * 0.16;
  context.save();
  context.translate(centerX, centerY);
  context.globalAlpha = orbitOpacity;
  context.lineWidth = Math.max(0.6, Math.min(width, height) / 500);
  context.shadowColor = "rgba(173, 191, 255, 0.7)";
  context.shadowBlur = 8 + richness * 10;
  context.strokeStyle = "rgba(194, 208, 255, 0.76)";
  context.beginPath();
  context.ellipse(0, 0, width * 0.31, height * 0.28, -0.23, 0, Math.PI * 2);
  context.stroke();
  context.rotate(0.72);
  context.globalAlpha = orbitOpacity * 0.7;
  context.strokeStyle = "rgba(163, 139, 250, 0.72)";
  context.beginPath();
  context.ellipse(0, 0, width * 0.39, height * 0.19, 0, 0, Math.PI * 2);
  context.stroke();
  context.restore();
}

function drawSessionConstellation(context, width, height, sessions, richness) {
  const recentSessions = sessions
    .filter(
      (session) =>
        Number.isFinite(session.durationMs) &&
        session.durationMs > 0 &&
        SUBJECT_COLORS[session.subject]
    )
    .sort((first, second) => first.startedAt - second.startedAt)
    .slice(-CONSTELLATION_POSITIONS.length);
  const stars = recentSessions.map((session, index) => {
    const [x, y] = CONSTELLATION_POSITIONS[
      CONSTELLATION_POSITIONS.length - recentSessions.length + index
    ];
    return {
      x: x * width,
      y: y * height,
      color: SUBJECT_COLORS[session.subject],
      size: 1.8 + Math.min(1.5, Math.sqrt(session.durationMs / HOURS_IN_MS) * 0.65),
    };
  });

  context.save();
  context.globalAlpha = 0.18 + richness * 0.3;
  context.lineWidth = Math.max(0.65, Math.min(width, height) / 420);
  stars.slice(1).forEach((star, index) => {
    const previous = stars[index];
    const gradient = context.createLinearGradient(previous.x, previous.y, star.x, star.y);
    gradient.addColorStop(0, `rgba(${previous.color.rgb}, 0)`);
    gradient.addColorStop(0.5, "rgba(192, 210, 255, 0.52)");
    gradient.addColorStop(1, `rgba(${star.color.rgb}, 0)`);
    context.strokeStyle = gradient;
    context.beginPath();
    context.moveTo(previous.x, previous.y);
    context.lineTo(star.x, star.y);
    context.stroke();
  });
  context.restore();

  const glowScale = Math.max(0.65, Math.min(1.4, Math.min(width, height) / 300));
  stars.forEach((star) => {
    const glow = context.createRadialGradient(
      star.x,
      star.y,
      0,
      star.x,
      star.y,
      15 * glowScale
    );
    glow.addColorStop(0, `rgba(${star.color.rgb}, 0.7)`);
    glow.addColorStop(0.3, `rgba(${star.color.rgb}, 0.2)`);
    glow.addColorStop(1, `rgba(${star.color.rgb}, 0)`);
    context.fillStyle = glow;
    context.beginPath();
    context.arc(star.x, star.y, 15 * glowScale, 0, Math.PI * 2);
    context.fill();

    context.save();
    context.globalAlpha = 0.72 + richness * 0.28;
    context.shadowColor = star.color.hex;
    context.shadowBlur = 7 * glowScale;
    context.fillStyle = star.color.hex;
    context.beginPath();
    context.arc(star.x, star.y, star.size * glowScale, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#f5f8ff";
    context.beginPath();
    context.arc(star.x, star.y, Math.max(0.65, star.size * 0.35), 0, Math.PI * 2);
    context.fill();
    context.restore();
  });
}

function createDustStars() {
  let seed = 48271;
  const next = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  return Array.from({ length: 180 }, () => ({
    x: next(),
    y: next(),
    size: 0.48 + next() * 1.12,
    alpha: 0.4 + next() * 0.55,
    tint: next() > 0.82 ? "#b9c8ff" : "#e7efff",
  }));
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

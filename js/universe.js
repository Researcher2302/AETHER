"use strict";

import { loadTimerData, saveTimerData } from "./storage.js";
import { getSessionIntervals, getStreakStats } from "./focus-stats.js";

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
const STAR_DATE_FORMATTER = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
});
const COLLECTIBLES = [
  { name: "First Star", type: "Star", kind: "star", unlockStageId: "star-formation", description: "A first point of stellar ignition, born from the quiet gravity of your focused hours." },
  { name: "Binary Stars", type: "Star system", kind: "binary", unlockStageId: "constellations", description: "Two companion stars orbit in a shared rhythm, bound together by the focus that brought them into view." },
  { name: "Star Cluster", type: "Open cluster", kind: "constellation", unlockStageId: "constellations", description: "A dense stellar association of crisp white and sapphire-blue points suspended in a faint veil of cosmic mist." },
  { name: "Nebula Bloom", type: "Emission nebula", kind: "nebula", unlockStageId: "nebula", description: "A cloud of ionized dust where new stars take shape, colored by the subjects you return to." },
  { name: "Planetary Nebula", type: "Planetary nebula", kind: "planetary-nebula", unlockStageId: "nebula", description: "A luminous shell of gas surrounding the remnant of a star at the end of its life." },
  { name: "Lunar Companion", type: "Moon", kind: "moon", unlockStageId: "solar-systems", description: "A quiet moon, carved by shadow and silver light, keeping watch over your growing system." },
  { name: "First Planet", type: "Planet", kind: "planet", unlockStageId: "solar-systems", description: "A world with its own atmosphere and seasons, circling the star at the heart of your system." },
  { name: "Ringed World", type: "Planet", kind: "ringed-planet", unlockStageId: "galaxy", description: "A distant giant wrapped in rings of ice and dust: a small universe inside the larger one." },
  { name: "Spiral Galaxy", type: "Galaxy", kind: "galaxy", unlockStageId: "galaxy", description: "A spiral island of stars, assembled from every subject and every session in your universe." },
  { name: "Relativistic Black Hole", type: "Black hole", kind: "black-hole", unlockStageId: "galaxy", description: "A dark horizon wrapped in a radiant accretion disk, revealed at the edge of your universe." },
];
const COLLECTION_LAYOUT = [
  [0.12, 0.3], [0.31, 0.3], [0.5, 0.3], [0.69, 0.3], [0.88, 0.3],
  [0.12, 0.7], [0.31, 0.7], [0.5, 0.7], [0.69, 0.7], [0.88, 0.7],
];
const CELESTIAL_IMAGE_BY_KIND = {
  star: "./assets/idk.png",
  nebula: "./assets/cosmic.png",
  "planetary-nebula": "./assets/nubula.png",
  galaxy: "./assets/galaxy.png",
  "black-hole": "./assets/dd.png",
};

function getStageHeroKind(stageId) {
  if (stageId === "galaxy") return "black-hole";
  if (stageId === "nebula") return "nebula";
  return "star";
}

const timelineElements = {
  list: document.getElementById("cosmic-timeline"),
  empty: document.getElementById("cosmic-timeline-empty"),
  feedback: document.getElementById("cosmic-timeline-feedback"),
};

const collectionElements = {
  total: document.getElementById("collection-total"),
  grid: document.getElementById("celestial-collection-grid"),
};
const skyElements = {
  stage: document.querySelector("#universe-view .stage-cosmos"),
  expand: document.querySelector("[data-sky-expand]"),
  exit: document.querySelector("[data-sky-exit]"),
  quickJumps: document.querySelector("[data-sky-quick-jumps]"),
  inspector: document.querySelector("[data-sky-inspector]"),
  inspectorTitle: document.querySelector("[data-sky-inspector-title]"),
  inspectorMilestone: document.querySelector("[data-sky-inspector-milestone]"),
  inspectorDate: document.querySelector("[data-sky-inspector-date]"),
  inspectorSubject: document.querySelector("[data-sky-inspector-subject]"),
  inspectorClose: document.querySelector("[data-sky-inspector-close]"),
};
const specimenElements = {
  backdrop: document.getElementById("celestial-specimen-modal"),
  close: document.getElementById("close-celestial-specimen"),
  type: document.getElementById("celestial-specimen-type"),
  title: document.getElementById("celestial-specimen-title"),
  art: document.getElementById("celestial-specimen-art"),
  description: document.getElementById("celestial-specimen-description"),
  stats: document.getElementById("celestial-specimen-stats"),
  status: document.getElementById("celestial-specimen-status"),
};
const postcardElements = {
  button: document.getElementById("save-postcard-button"),
  feedback: document.getElementById("postcard-feedback"),
};
const sceneRenderers = [];
const DUST_STARS = createDustStars();
const NEBULA_DUST = createNebulaDust();
let latestUniverseData = null;
let specimenFocusKind = null;
let sceneResizeObserver = null;
let sceneIntersectionObserver = null;
let animationFrameId = null;
let lastAnimationFrameAt = 0;
const failedCelestialImages = new Set();
const canvasCelestialImages = new Map();
let selectedCelestialKind = null;
let lastHeroStageId = null;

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
  if (typeof IntersectionObserver !== "undefined") {
    sceneIntersectionObserver = new IntersectionObserver((entries) => {
      entries.forEach(({ target, isIntersecting }) => {
        const renderer = sceneRenderers.find((item) => item.scene === target);
        if (!renderer) return;
        renderer.isVisible = isIntersecting;
        if (isIntersecting) {
          drawScene(renderer);
          scheduleStarfieldAnimation();
        }
      });
      stopSceneLoopsWhenIdle();
    });
    scenes.forEach((scene) => sceneIntersectionObserver.observe(scene));
  }
  if (typeof ResizeObserver !== "undefined") {
    sceneResizeObserver = new ResizeObserver((entries) => {
      entries.forEach(({ target }) => {
        const renderer = sceneRenderers.find((item) => item.scene === target);
        if (renderer) {
          drawScene(renderer);
          scheduleStarfieldAnimation();
        }
      });
    });
    scenes.forEach((scene) => sceneResizeObserver.observe(scene));
  } else {
    window.addEventListener("resize", () => {
      sceneRenderers.forEach((renderer) => drawScene(renderer));
      scheduleStarfieldAnimation();
    });
  }

  window.addEventListener("aether:timer-data-changed", renderUniverse);
  window.addEventListener("aether:session-completed", handleSessionCompleted);
  window.addEventListener("storage", (event) => {
    if (event.key === "aether.timer.v1") renderUniverse();
  });
  document.addEventListener("visibilitychange", handleVisibilityChange);
  window.addEventListener("deviceorientation", handleDeviceOrientation, { passive: true });
  postcardElements.button.addEventListener("click", savePostcard);
  collectionElements.grid.addEventListener("click", handleCollectionClick);
  skyElements.expand.addEventListener("click", () => setExpandedSky(true));
  skyElements.exit.addEventListener("click", () => setExpandedSky(false));
  skyElements.inspectorClose.addEventListener("click", closeSkyInspector);
  skyElements.quickJumps.addEventListener("click", handleSkyJump);
  specimenElements.close.addEventListener("click", closeSpecimen);
  specimenElements.backdrop.addEventListener("click", (event) => {
    if (event.target === specimenElements.backdrop) closeSpecimen();
  });
  document.addEventListener("keydown", handleSpecimenKeydown);
  document.addEventListener("keydown", handleUniverseKeydown);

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
    latestUniverseData = data;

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
    if (lastHeroStageId !== progress.stage.id) {
      lastHeroStageId = progress.stage.id;
      selectedCelestialKind = getStageHeroKind(progress.stage.id);
    }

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
        const hoveredId = renderer.sessionStars[renderer.hoveredStarIndex]?.id;
        const pinnedId = renderer.sessionStars[renderer.pinnedStarIndex]?.id;
        const sessionSignature = JSON.stringify(
          data.completedSessions.map((session) => [
            session.id,
            session.startedAt,
            session.durationMs,
            session.subject,
          ])
        );
        if (renderer.sessionSignature !== sessionSignature) {
          renderer.sessionSignature = sessionSignature;
          renderer.staticLayers = null;
          renderer.sessionStars = createSessionStars(data.completedSessions);
          updateWebGLUniverse(renderer, data.completedSessions);
        } else if (renderer.sessionStars.length === 0 && data.completedSessions.length > 0) {
          renderer.sessionStars = createSessionStars(data.completedSessions);
        }
        renderer.hoveredStarIndex = renderer.sessionStars.findIndex(
          (star) => star.id === hoveredId
        );
        renderer.pinnedStarIndex = renderer.sessionStars.findIndex(
          (star) => star.id === pinnedId
        );
        const activeStarIndex = getActiveStarIndex(renderer);
        if (activeStarIndex >= 0) {
          drawScene(renderer);
          const position = getSessionStarScreenPosition(renderer, activeStarIndex);
          showSessionTooltip(
            renderer,
            activeStarIndex,
            position.x,
            position.y
          );
        } else {
          hideSessionTooltip(renderer);
        }
        updateRendererCollection(
          renderer,
          data.universeTimeline,
          progress.stage.id,
          selectedCelestialKind
        );
        drawScene(renderer);
        scheduleStarfieldAnimation();
      }
      const unlockedCount = COLLECTIBLES.filter((item) =>
        data.universeTimeline.some((entry) => entry.stageId === item.unlockStageId)
      ).length;
      scene.setAttribute(
        "aria-label",
        `${progress.stage.name} universe, ${lifetimeText} of lifetime focus. ` +
          `${unlockedCount} celestial specimens unlocked. Drag to orbit or tap a specimen to inspect it.`
      );
    });
    renderTimeline(data.universeTimeline);
    renderCollection(data.universeTimeline, selectedCelestialKind);
    renderSkyQuickJumps(data.universeTimeline, selectedCelestialKind);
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

function renderCollection(timeline, activeKind) {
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
    const card = document.createElement("button");
    card.type = "button";
    card.className =
      `celestial-card${isCollected ? " is-collected" : " is-locked"}` +
      `${isCollected && item.kind === activeKind ? " is-active" : ""}`;
    card.dataset.specimen = item.kind;
    card.setAttribute("aria-pressed", String(isCollected && item.kind === activeKind));
    card.setAttribute(
      "aria-label",
      isCollected
        ? `Focus on ${item.name}`
        : `Inspect ${item.name}, locked until ${unlockStage.startHours} hours`
    );
    if (!isCollected) card.setAttribute("aria-haspopup", "dialog");

    const artwork = document.createElement("div");
    artwork.className = `celestial-art celestial-art-${item.kind}`;
    artwork.setAttribute("aria-hidden", "true");
    artwork.appendChild(createCelestialArtwork(item));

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

let illustrationId = 0;

function createCelestialArtwork(item) {
  const imagePath = CELESTIAL_IMAGE_BY_KIND[item.kind];
  if (!imagePath) return createCelestialIllustration(item);

  const image = document.createElement("img");
  image.src = new URL(imagePath, document.baseURI).href;
  image.alt = "";
  image.decoding = "async";
  image.draggable = false;
  image.addEventListener("error", () => {
    reportCelestialImageFailure(imagePath);
    image.replaceWith(createCelestialIllustration(item));
  }, { once: true });
  return image;
}

function createCelestialIllustration(item) {
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  const id = `specimen-${item.kind}-${illustrationId++}`;
  svg.setAttribute("viewBox", "0 0 120 120");
  svg.setAttribute("focusable", "false");

  const defs = document.createElementNS(namespace, "defs");
  const glow = document.createElementNS(namespace, "radialGradient");
  glow.id = `${id}-glow`;
  [
    { offset: "0%", color: "#eaf7ff", opacity: "0.95" },
    { offset: "28%", color: "#9bbcff", opacity: "0.42" },
    { offset: "100%", color: "#5886ff", opacity: "0" },
  ].forEach((stopData) => {
    const stop = document.createElementNS(namespace, "stop");
    stop.setAttribute("offset", stopData.offset);
    stop.setAttribute("stop-color", stopData.color);
    stop.setAttribute("stop-opacity", stopData.opacity);
    glow.appendChild(stop);
  });
  defs.appendChild(glow);

  const planet = document.createElementNS(namespace, "radialGradient");
  planet.id = `${id}-planet`;
  [
    { offset: "0%", color: "#f0d7b6" },
    { offset: "52%", color: item.kind === "planet" ? "#6e9db5" : "#b29bd4" },
    { offset: "100%", color: "#1d3154" },
  ].forEach((stopData) => {
    const stop = document.createElementNS(namespace, "stop");
    stop.setAttribute("offset", stopData.offset);
    stop.setAttribute("stop-color", stopData.color);
    planet.appendChild(stop);
  });
  defs.appendChild(planet);
  const amber = document.createElementNS(namespace, "radialGradient");
  amber.id = `${id}-amber`;
  [
    { offset: "0%", color: "#fffdf1" },
    { offset: "24%", color: "#ffe0a2" },
    { offset: "58%", color: "#ff9f4f" },
    { offset: "100%", color: "#f35b45", opacity: "0" },
  ].forEach((stopData) => {
    const stop = document.createElementNS(namespace, "stop");
    stop.setAttribute("offset", stopData.offset);
    stop.setAttribute("stop-color", stopData.color);
    if (stopData.opacity) stop.setAttribute("stop-opacity", stopData.opacity);
    amber.appendChild(stop);
  });
  defs.appendChild(amber);

  const clip = document.createElementNS(namespace, "clipPath");
  clip.id = `${id}-clip`;
  const clipCircle = document.createElementNS(namespace, "circle");
  clipCircle.setAttribute("cx", "60");
  clipCircle.setAttribute("cy", "60");
  clipCircle.setAttribute("r", "23");
  clip.appendChild(clipCircle);
  defs.appendChild(clip);
  svg.appendChild(defs);

  const backdrop = document.createElementNS(namespace, "rect");
  backdrop.setAttribute("width", "120");
  backdrop.setAttribute("height", "120");
  backdrop.setAttribute("rx", "14");
  backdrop.setAttribute("fill", "#07101e");
  svg.appendChild(backdrop);

  const add = (tag, attributes, parent = svg) => {
    const element = document.createElementNS(namespace, tag);
    Object.entries(attributes).forEach(([name, value]) => {
      element.setAttribute(name, String(value));
    });
    parent.appendChild(element);
    return element;
  };
  let seed = hashSessionId(item.kind) + 1;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  for (let index = 0; index < 52; index += 1) {
    add("circle", {
      cx: 5 + random() * 110,
      cy: 5 + random() * 110,
      r: random() < 0.13 ? 1.15 : 0.42 + random() * 0.5,
      fill: random() < 0.24 ? "#8cc8ff" : "#e7eef8",
      opacity: 0.38 + random() * 0.5,
    });
  }

  if (item.kind === "star") {
    add("circle", { cx: 60, cy: 60, r: 25, fill: `url(#${id}-glow)` });
    add("circle", { cx: 60, cy: 60, r: 12, fill: "#dcefff" });
    add("circle", { cx: 60, cy: 60, r: 7, fill: "#ffffff" });
    add("path", {
      d: "M60 24v23M60 73v23M24 60h23M73 60h23M35 35l16 16M69 69l16 16M85 35 69 51M51 69 35 85",
      stroke: "#e5f4ff", "stroke-width": 0.75, opacity: 0.62,
    });
  } else if (item.kind === "binary") {
    add("ellipse", {
      cx: 60, cy: 60, rx: 38, ry: 18,
      fill: "none", stroke: "#a7bfd9", "stroke-width": 0.8, opacity: 0.48,
      transform: "rotate(-24 60 60)",
    });
    add("circle", { cx: 45, cy: 60, r: 20, fill: `url(#${id}-amber)` });
    add("circle", { cx: 45, cy: 60, r: 6.5, fill: "#fff5de" });
    add("circle", { cx: 77, cy: 59, r: 17, fill: `url(#${id}-glow)` });
    add("circle", { cx: 77, cy: 59, r: 5, fill: "#f4fbff" });
    add("path", {
      d: "M45 32v56M17 60h56M77 36v46M54 59h46",
      stroke: "#dcecff", "stroke-width": 0.7, opacity: 0.58,
    });
  } else if (item.kind === "constellation") {
    add("ellipse", {
      cx: 60, cy: 63, rx: 37, ry: 17, fill: "none",
      stroke: "#668eb7", "stroke-width": 7, opacity: 0.09,
      transform: "rotate(-23 60 63)",
    });
    for (let point = 0; point < 120; point += 1) {
      const angle = random() * Math.PI * 2;
      const radius = Math.sqrt(random()) * 47;
      add("circle", {
        cx: 60 + Math.cos(angle) * radius,
        cy: 60 + Math.sin(angle) * radius * 0.7,
        r: point % 13 === 0 ? 1.4 : 0.45 + random() * 0.45,
        fill: random() < 0.26 ? "#71b7ff" : "#f2f6fc",
        opacity: 0.58 + random() * 0.38,
      });
    }
  } else if (item.kind === "nebula" || item.kind === "planetary-nebula") {
    add("path", {
      d: "M9 67C20 48 36 42 46 49s12 22 27 23 25-16 40-7 11 22 1 31",
      fill: "none", stroke: "#e66aa8", "stroke-width": 8, opacity: 0.24,
      "stroke-linecap": "round",
    });
    add("path", {
      d: "M17 83C28 98 40 95 50 83s14-29 26-28 17 20 31 15 18-12 24-19",
      fill: "none", stroke: "#53d5bd", "stroke-width": 7, opacity: 0.22,
      "stroke-linecap": "round",
    });
    add("path", {
      d: "M14 61C28 46 39 49 49 62s12 23 23 18 19-25 34-21 18 10 25 6",
      fill: "none", stroke: "#db8abf", "stroke-width": 1.5, opacity: 0.84,
    });
    add("circle", { cx: 61, cy: 62, r: 17, fill: "#02040a" });
    add("circle", { cx: 61, cy: 62, r: 20, fill: "none", stroke: "#222334", "stroke-width": 1.2 });
    for (let point = 0; point < 18; point += 1) {
      const angle = random() * Math.PI * 2;
      const radius = 24 + random() * 26;
      add("circle", {
        cx: 61 + Math.cos(angle) * radius,
        cy: 62 + Math.sin(angle) * radius * 0.65,
        r: random() < 0.3 ? 1 : 0.5,
        fill: random() < 0.5 ? "#e891bd" : "#69d7c3",
        opacity: 0.78,
      });
    }
  } else if (item.kind === "moon") {
    add("circle", { cx: 60, cy: 60, r: 30, fill: "#e4e9e9" });
    [[42, 48, 4], [54, 41, 2.5], [41, 69, 3], [57, 78, 2], [48, 59, 1.8]].forEach(([cx, cy, r]) => {
      add("circle", { cx, cy, r, fill: "none", stroke: "#6b7780", "stroke-width": 1.2, opacity: 0.82 });
      add("circle", { cx: cx - 0.6, cy: cy - 0.7, r: r * 0.38, fill: "#f7f8f5", opacity: 0.52 });
    });
    add("circle", { cx: 75, cy: 60, r: 30, fill: "#02040a" });
    add("path", { d: "M57 31A30 30 0 0 0 57 89", fill: "none", stroke: "#f0f3f1", "stroke-width": 1.4, opacity: 0.92 });
  } else if (item.kind === "planet" || item.kind === "ringed-planet") {
    if (item.kind === "ringed-planet") {
      add("ellipse", {
        cx: 60, cy: 61, rx: 43, ry: 13, fill: "none",
        stroke: "#d8c6f4", "stroke-width": 5, opacity: 0.5,
        transform: "rotate(-18 60 61)",
      });
    }
    const surface = add("g", { "clip-path": `url(#${id}-clip)` });
    add("circle", { cx: 60, cy: 60, r: 23, fill: `url(#${id}-planet)` }, surface);
    [
      { y: 48, color: "#e8d1b3", opacity: 0.36 },
      { y: 58, color: "#315879", opacity: 0.42 },
      { y: 70, color: "#c5a995", opacity: 0.46 },
    ].forEach(({ y, color, opacity }) => {
      add("path", {
        d: `M36 ${y}c10-4 26 4 48-1`,
        fill: "none", stroke: color, "stroke-width": 4, opacity,
      }, surface);
    });
    add("path", {
      d: "M51 37c-8 10-10 28-2 44",
      fill: "none", stroke: "#d5e7ee", "stroke-width": 1.1, opacity: 0.65,
    });
    add("path", {
      d: "M74 38c18 11 20 34 8 47",
      fill: "none", stroke: "#030812", "stroke-width": 7, opacity: 0.48,
    });
    if (item.kind === "ringed-planet") {
      add("ellipse", {
        cx: 60, cy: 61, rx: 43, ry: 13, fill: "none",
        stroke: "#eadcf7", "stroke-width": 1.1, opacity: 0.9,
        transform: "rotate(-18 60 61)",
      });
    }
  } else if (item.kind === "galaxy") {
    add("ellipse", {
      cx: 60, cy: 61, rx: 38, ry: 14, fill: "none",
      stroke: "#557ad5", "stroke-width": 8, opacity: 0.18,
      transform: "rotate(-25 60 61)",
    });
    add("path", {
      d: "M60 61C34 48 30 35 40 30c12-6 28 2 28 12s-11 14-18 7",
      fill: "none", stroke: "#4b9df0", "stroke-width": 3.2, opacity: 0.82,
    });
    add("path", {
      d: "M60 61C82 46 98 48 98 59s-12 18-20 12 0-16 10-11",
      fill: "none", stroke: "#b27dd7", "stroke-width": 3, opacity: 0.8,
    });
    add("path", {
      d: "M60 61C75 78 71 94 59 94s-17-10-10-17 15 0 12 8",
      fill: "none", stroke: "#518ddf", "stroke-width": 2.8, opacity: 0.76,
    });
    for (let knot = 0; knot < 24; knot += 1) {
      const angle = random() * Math.PI * 2;
      const radius = 12 + random() * 27;
      add("circle", {
        cx: 60 + Math.cos(angle) * radius,
        cy: 61 + Math.sin(angle) * radius * 0.54,
        r: 0.65 + random() * 0.8,
        fill: random() < 0.6 ? "#d789dc" : "#82c9ff",
        opacity: 0.82,
      });
    }
    add("circle", { cx: 60, cy: 61, r: 7, fill: "#fff1d2" });
    add("circle", { cx: 60, cy: 61, r: 3.2, fill: "#ffffff" });
  } else if (item.kind === "black-hole") {
    add("ellipse", {
      cx: 60, cy: 62, rx: 39, ry: 13,
      fill: "none", stroke: "#d28bff", "stroke-width": 9, opacity: 0.3,
      transform: "rotate(-18 60 62)",
    });
    add("ellipse", {
      cx: 60, cy: 62, rx: 39, ry: 13,
      fill: "none", stroke: "#85dfff", "stroke-width": 2, opacity: 0.92,
      transform: "rotate(-18 60 62)",
    });
    add("circle", { cx: 60, cy: 61, r: 19, fill: "#02040a" });
    add("circle", {
      cx: 60, cy: 61, r: 20.5, fill: "none",
      stroke: "#e5d6ff", "stroke-width": 1.2, opacity: 0.9,
    });
  }
  return svg;
}

function handleCollectionClick(event) {
  const card = event.target.closest("[data-specimen]");
  if (!card || !collectionElements.grid.contains(card)) return;
  const item = COLLECTIBLES.find((specimen) => specimen.kind === card.dataset.specimen);
  if (!item) return;
  const isCollected = card.classList.contains("is-collected");
  if (isCollected) {
    focusCelestialInStage(item);
  } else {
    openSpecimen(item, false, card);
  }
}

function renderSkyQuickJumps(timeline, activeKind) {
  const unlocked = new Set(timeline.map((entry) => entry.stageId));
  const items = COLLECTIBLES.filter((item) => unlocked.has(item.unlockStageId));
  skyElements.quickJumps.replaceChildren();
  skyElements.quickJumps.hidden = items.length === 0;
  items.forEach((item) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "sky-quick-jump";
    button.dataset.skyJump = item.kind;
    button.setAttribute("aria-pressed", String(item.kind === activeKind));
    button.textContent = item.name;
    button.setAttribute("aria-label", `Focus on ${item.name}`);
    skyElements.quickJumps.appendChild(button);
  });
}

function handleSkyJump(event) {
  const button = event.target.closest("[data-sky-jump]");
  const item = COLLECTIBLES.find((specimen) => specimen.kind === button?.dataset.skyJump);
  if (item) focusCelestialInStage(item);
}

function focusCelestialInStage(item) {
  const stageRenderer = sceneRenderers.find((renderer) => renderer.scene === skyElements.stage);
  if (!stageRenderer) return;
  const focus = () => {
    setHeroSelection(item.kind);
    showSkyInspector(item);
    skyElements.stage.scrollIntoView({
      behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      block: "center",
    });
  };
  if (document.querySelector("#universe-view")?.hidden) {
    document.querySelector('[data-route="universe"]')?.click();
    window.setTimeout(focus, 180);
  } else {
    focus();
  }
}

function setHeroSelection(kind) {
  selectedCelestialKind = kind;
  sceneRenderers.forEach((renderer) => setRendererHero(renderer, kind, true));
  collectionElements.grid.querySelectorAll("[data-specimen]").forEach((card) => {
    const active = card.dataset.specimen === kind && card.classList.contains("is-collected");
    card.classList.toggle("is-active", active);
    card.setAttribute("aria-pressed", String(active));
  });
  skyElements.quickJumps.querySelectorAll("[data-sky-jump]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.skyJump === kind));
  });
}

function showSkyInspector(item) {
  const details = getCelestialDetails(item);
  skyElements.inspectorTitle.textContent = item.name;
  skyElements.inspectorMilestone.textContent =
    `${details.stage.startHours}h · ${details.stage.name}`;
  skyElements.inspectorDate.textContent = details.reachedAt
    ? formatTimelineDate(details.reachedAt)
    : "Not yet unlocked";
  skyElements.inspectorSubject.textContent = details.topSubject;
  skyElements.inspector.hidden = false;
}

function getCelestialDetails(item) {
  const stage = STAGES.find((candidate) => candidate.id === item.unlockStageId);
  const milestone = latestUniverseData?.universeTimeline.find(
    (entry) => entry.stageId === item.unlockStageId
  );
  const subjectTotals = Object.fromEntries(
    Object.keys(SUBJECT_COLORS).map((subject) => [subject, 0])
  );
  (latestUniverseData?.completedSessions || []).forEach((session) => {
    if (Object.hasOwn(subjectTotals, session.subject)) {
      subjectTotals[session.subject] += session.durationMs;
    }
  });
  const topSubject = Object.entries(subjectTotals).sort(
    (first, second) => second[1] - first[1]
  )[0];
  return {
    stage,
    reachedAt: milestone ? milestone.reachedAt : null,
    topSubject: topSubject?.[1] > 0 ? topSubject[0] : "No focus yet",
  };
}

function closeSkyInspector() {
  skyElements.inspector.hidden = true;
  const stageRenderer = sceneRenderers.find((renderer) => renderer.scene === skyElements.stage);
  if (stageRenderer) stageRenderer.focusedSpecimenKind = null;
}

function setExpandedSky(expanded) {
  skyElements.stage.classList.toggle("is-expanded", expanded);
  document.body.classList.toggle("universe-sky-expanded", expanded);
  skyElements.expand.hidden = expanded;
  skyElements.exit.hidden = !expanded;
  if (expanded) skyElements.exit.focus();
  else skyElements.expand.focus();
  const stageRenderer = sceneRenderers.find((renderer) => renderer.scene === skyElements.stage);
  if (stageRenderer) {
    stageRenderer.isVisible = expanded || isSceneVisible(stageRenderer);
    requestAnimationFrame(() => {
      drawScene(stageRenderer);
      scheduleStarfieldAnimation();
    });
  }
}

function handleUniverseKeydown(event) {
  if (event.key === "Escape" && skyElements.stage.classList.contains("is-expanded")) {
    setExpandedSky(false);
  }
}

function openSpecimen(item, isCollected, opener) {
  const sessions = latestUniverseData?.completedSessions || [];
  const subjectFocus = Object.keys(SUBJECT_COLORS)
    .map((subject) => {
      const duration = sessions
        .filter((session) => session.subject === subject)
        .reduce((total, session) => total + session.durationMs, 0);
      return duration > 0 ? `${subject} ${formatLifetime(duration)}` : null;
    })
    .filter(Boolean);
  specimenElements.type.textContent = item.type;
  specimenElements.title.textContent = item.name;
  specimenElements.art.replaceChildren(createCelestialArtwork(item));
  specimenElements.description.textContent = item.description;
  specimenElements.stats.textContent =
    `${sessions.length} completed ${sessions.length === 1 ? "session" : "sessions"} · ` +
    `${formatLifetime(getLifetimeFocusMs(sessions))} focused` +
    (subjectFocus.length > 0 ? ` · ${subjectFocus.join(" · ")}` : "");
  const details = getCelestialDetails(item);
  specimenElements.status.textContent = isCollected
    ? `Collected · ${details.stage.startHours}h milestone reached ${details.reachedAt ? formatTimelineDate(details.reachedAt) : "date unavailable"} · top subject ${details.topSubject}`
    : `Awaiting discovery · ${details.stage.startHours}h milestone · top subject ${details.topSubject}`;
  specimenElements.backdrop.hidden = false;
  specimenElements.close.focus();
  specimenOpener = opener;
  specimenFocusKind = item.kind;
}

let specimenOpener = null;

function closeSpecimen() {
  if (specimenElements.backdrop.hidden) return;
  specimenElements.backdrop.hidden = true;
  const fallback = specimenFocusKind
    ? collectionElements.grid.querySelector(`[data-specimen="${specimenFocusKind}"]`)
    : null;
  const firstCard = collectionElements.grid.querySelector(".celestial-card");
  (specimenOpener?.isConnected ? specimenOpener : fallback || firstCard)?.focus();
  specimenOpener = null;
  specimenFocusKind = null;
}

function handleSpecimenKeydown(event) {
  if (event.key === "Escape" && !specimenElements.backdrop.hidden) {
    closeSpecimen();
    return;
  }
  if (event.key !== "Tab" || specimenElements.backdrop.hidden) return;
  const focusable = [...specimenElements.backdrop.querySelectorAll(
    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )];
  if (focusable.length === 0) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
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
  const tooltip = document.createElement("div");
  tooltip.className = "cosmic-star-tooltip";
  tooltip.setAttribute("role", "status");
  tooltip.setAttribute("aria-live", "polite");
  tooltip.hidden = true;
  scene.insertBefore(canvas, scene.firstChild);
  scene.appendChild(tooltip);
  scene.setAttribute("role", "group");

  const renderer = {
    scene,
    canvas,
    context: null,
    three: null,
    tooltip,
    richness: 0,
    sessionStars: [],
    hoveredStarIndex: -1,
    pinnedStarIndex: -1,
    isVisible: typeof IntersectionObserver === "undefined",
    sessionSignature: "",
    staticLayers: null,
    parallaxX: 0,
    parallaxY: 0,
    targetParallaxX: 0,
    targetParallaxY: 0,
    unlockedCollectionKinds: new Set(),
    pointerPositions: new Map(),
    pinchDistance: 0,
    pinchCenter: null,
    focusedSpecimenKind: null,
    heroSpecimenKind: null,
    heroTransition: null,
    heroStageId: null,
  };
  if (window.THREE) {
    try {
      renderer.three = createThreeUniverse(renderer);
    } catch (error) {
      console.error("The WebGL universe could not be initialized; using the canvas renderer.", error);
      const fallbackCanvas = document.createElement("canvas");
      fallbackCanvas.className = "cosmic-scene-canvas";
      fallbackCanvas.setAttribute("aria-hidden", "true");
      scene.replaceChild(fallbackCanvas, renderer.canvas);
      renderer.canvas = fallbackCanvas;
    }
  } else {
    console.warn("Three.js did not load; using the canvas universe renderer.");
  }
  if (!renderer.three) {
    renderer.context = renderer.canvas.getContext("2d");
    if (!renderer.context) throw new Error("The universe visual could not be rendered.");
    scene.dataset.renderer = "canvas";
  } else {
    scene.dataset.renderer = "webgl";
  }
  scene.style.touchAction = "none";
  scene.addEventListener("pointerdown", (event) => handleScenePointerDown(renderer, event));
  scene.addEventListener("pointermove", (event) => handleScenePointerMove(renderer, event));
  scene.addEventListener("pointerleave", (event) => handleScenePointerLeave(renderer, event));
  scene.addEventListener("pointerup", (event) => handleScenePointerUp(renderer, event));
  scene.addEventListener("pointercancel", (event) => handleScenePointerUp(renderer, event));
  scene.addEventListener("wheel", (event) => handleSceneWheel(renderer, event), { passive: false });
  return renderer;
}

function createThreeUniverse(renderer) {
  const THREE = window.THREE;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#02040a");

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  camera.position.set(0, 0, 11);
  camera.lookAt(0, 0, 0);
  const webgl = new THREE.WebGLRenderer({
    canvas: renderer.canvas,
    alpha: false,
    antialias: true,
    powerPreference: "low-power",
  });
  webgl.outputColorSpace = THREE.SRGBColorSpace;
  webgl.toneMapping = THREE.ACESFilmicToneMapping;
  webgl.toneMappingExposure = 1.25;
  webgl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));

  const world = new THREE.Group();
  scene.add(world);
  scene.add(new THREE.AmbientLight("#9aacc8", 0.58));
  const keyLight = new THREE.DirectionalLight("#d9e8ff", 1.15);
  keyLight.position.set(-3.5, 4.5, 8);
  scene.add(keyLight);

  const particleMaterial = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      attribute float aSize;
      attribute float aPhase;
      attribute float aOpacity;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vTwinkle;
      uniform float uTime;
      void main() {
        vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewPosition;
        gl_PointSize = 1.0;
        vColor = color;
        vAlpha = aOpacity;
        vTwinkle = 0.94 + 0.06 * sin(uTime * 0.8 + aPhase);
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vAlpha;
      varying float vTwinkle;
      void main() {
        gl_FragColor = vec4(vColor, vAlpha * vTwinkle);
      }
    `,
    transparent: true,
    depthWrite: false,
    vertexColors: true,
    blending: THREE.AdditiveBlending,
  });

  const starField = createPointCloud(THREE, 800, particleMaterial, (random) => {
    const theta = random() * Math.PI * 2;
    const vertical = random() * 2 - 1;
    const radius = 5 + random() * 21;
    const planar = Math.sqrt(1 - vertical * vertical);
    return {
      position: [Math.cos(theta) * planar * radius, vertical * radius, Math.sin(theta) * planar * radius],
      size: 1,
      opacity: 0.3 + random() * 0.55,
    };
  });
  world.add(starField.points);

  const collectionGroup = new THREE.Group();
  world.add(collectionGroup);
  const collectionBodies = buildCollectionBodies(THREE, collectionGroup);

  const sessionPoints = new THREE.Points(
    new THREE.BufferGeometry(),
    particleMaterial
  );
  sessionPoints.renderOrder = 4;
  world.add(sessionPoints);
  const sessionLines = new THREE.LineSegments(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    })
  );
  world.add(sessionLines);

  return {
    scene,
    camera,
    webgl,
    world,
    particleMaterial,
    starField,
    collectionGroup,
    collectionBodies,
    sessionPoints,
    sessionLines,
    lastRenderedAt: performance.now(),
    lastWidth: -1,
    lastHeight: -1,
    targetRotationX: 0,
    targetRotationY: 0,
    focus: new THREE.Vector3(),
    targetFocus: new THREE.Vector3(),
    cameraDistance: 11,
    targetZoom: 11,
    focusedSpecimenKind: null,
    raycaster: new THREE.Raycaster(),
    pointer: new THREE.Vector2(),
  };
}

function arrangeCollectionBodies(renderer) {
  const universe = renderer.three;
  universe.collectionBodies.forEach((body) => {
    body.position.set(0, 0, 0);
  });
  universe.world.updateMatrixWorld(true);
}

function createDeepSpaceBackdrop(THREE) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("The deep-space background could not be created.");
  context.fillStyle = "#02040a";
  context.fillRect(0, 0, canvas.width, canvas.height);
  const haze = context.createRadialGradient(256, 128, 12, 256, 128, 252);
  haze.addColorStop(0, "rgba(6, 13, 26, 0.82)");
  haze.addColorStop(0.5, "rgba(4, 9, 18, 0.54)");
  haze.addColorStop(1, "rgba(2, 4, 10, 0)");
  context.fillStyle = haze;
  context.fillRect(0, 0, canvas.width, canvas.height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(140, 90),
    new THREE.MeshBasicMaterial({ map: texture, depthTest: false, depthWrite: false })
  );
  backdrop.position.z = -40;
  backdrop.renderOrder = -100;
  return backdrop;
}

function createNebulaLayers(THREE, world) {
  const vertexShader = `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `;
  const fragmentShader = `
    uniform float uTime;
    uniform float uLayer;
    uniform float uOpacity;
    varying vec2 vUv;
    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }
    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
        f.y
      );
    }
    float fbm(vec2 p) {
      float value = 0.0;
      float amplitude = 0.5;
      for (int octave = 0; octave < 4; octave++) {
        value += noise(p) * amplitude;
        p *= 2.03;
        amplitude *= 0.5;
      }
      return value;
    }
    void main() {
      vec2 p = (vUv - 0.5) * vec2(2.4, 1.45);
      p += vec2(uTime * 0.0015, uLayer * 0.19);
      vec2 alongAxis = normalize(vec2(1.0, -0.57));
      vec2 acrossAxis = vec2(-alongAxis.y, alongAxis.x);
      float along = dot(p, alongAxis);
      float across = dot(p, acrossAxis);
      float grain = fbm(p * vec2(7.5, 4.2) + uLayer * 2.0);
      float filaments = fbm(p * vec2(15.0, 6.0) - uLayer * 1.7);
      float ridge = exp(-pow((across + 0.035 * sin(along * 2.2 + uLayer)) * 2.35, 2.0));
      float threads = smoothstep(0.34, 0.76, filaments);
      float cloud = ridge * (0.18 + grain * 0.48 + threads * 0.32);
      float core = exp(-pow(across * 7.0, 2.0)) * smoothstep(0.28, 0.58, grain) * 0.18;
      float laneCenter = 0.035 * sin(along * 4.4 + uLayer) - 0.018;
      float darkLane = exp(-pow((across - laneCenter) * 44.0, 2.0)) * smoothstep(0.22, 0.48, grain);
      vec3 indigo = vec3(0.12, 0.13, 0.24);
      vec3 slate = vec3(0.14, 0.19, 0.27);
      vec3 violet = vec3(0.19, 0.15, 0.25);
      vec3 emerald = vec3(0.075, 0.16, 0.15);
      vec3 color = mix(indigo, slate, smoothstep(0.1, 0.85, grain));
      color = mix(color, violet, smoothstep(0.57, 0.9, filaments) * 0.38);
      color = mix(color, emerald, smoothstep(0.62, 0.92, grain + uLayer * 0.025) * 0.2);
      color = mix(color, vec3(0.004, 0.007, 0.014), darkLane * 0.97);
      float alpha = clamp((cloud * 0.095 + core * 0.055) * uOpacity, 0.0, 0.14);
      alpha = max(alpha, darkLane * 0.12 * uOpacity);
      gl_FragColor = vec4(color, alpha);
    }
  `;
  return [
    { z: -4.25, opacity: 0.72, rotation: -0.12 },
    { z: -4.65, opacity: 0.92, rotation: 0.06 },
    { z: -5.05, opacity: 0.63, rotation: -0.2 },
  ].map(({ z, opacity, rotation }, index) => {
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uLayer: { value: index },
        uOpacity: { value: opacity },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(19, 12), material);
    mesh.position.set(index % 2 ? 0.12 : -0.12, index * 0.08, z);
    mesh.rotation.z = rotation;
    mesh.renderOrder = 1 + index;
    world.add(mesh);
    return mesh;
  });
}

function createPointCloud(THREE, count, material, createParticle) {
  let seed = 89173;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);
  const opacities = new Float32Array(count);
  const colorSeeds = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  for (let index = 0; index < count; index += 1) {
    const particle = createParticle(random, index);
    positions.set(particle.position, index * 3);
    sizes[index] = particle.size;
    phases[index] = random() * Math.PI * 2;
    opacities[index] = particle.opacity;
    colorSeeds[index] = random();
    colors.set([0.72, 0.82, 1], index * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute("aOpacity", new THREE.BufferAttribute(opacities, 1));
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return { points, geometry, colorSeeds };
}

function gaussianRandom(random) {
  return (random() + random() + random() + random() - 2) * 1.9;
}

function buildPrimordialStage(THREE, group, particleMaterial) {
  const dust = createPointCloud(THREE, 260, particleMaterial, (random) => {
    const angle = random() * Math.PI * 2;
    const radius = 0.22 + random() * 2.5;
    return {
      position: [
        Math.cos(angle) * radius,
        Math.sin(angle) * radius * 0.64,
        (random() - 0.5) * 1.2,
      ],
      size: 0.65 + random() * 1.25,
      opacity: 0.16 + random() * 0.3,
    };
  });
  group.add(dust.points);
  group.userData.dust = dust;

  const core = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 24, 18),
    new THREE.MeshBasicMaterial({ color: "#d8d5eb" })
  );
  const spark = new THREE.Mesh(
    new THREE.SphereGeometry(0.045, 16, 12),
    new THREE.MeshBasicMaterial({ color: "#f3d9a1" })
  );
  spark.position.set(0.11, -0.04, 0.12);
  group.add(core, spark);
}

function buildStellarStage(THREE, group) {
  const pillars = [
    { x: -2.15, y: -0.05, scale: 1.0, lean: -0.1 },
    { x: 0, y: 0.05, scale: 0.88, lean: 0.07 },
    { x: 2.15, y: -0.08, scale: 0.96, lean: 0.12 },
  ];
  pillars.forEach(({ x, y, scale, lean }, index) => {
    const geometry = new THREE.CylinderGeometry(
      0.1 * scale,
      0.46 * scale,
      3.9 * scale,
      18,
      20,
      true
    );
    const positions = geometry.getAttribute("position");
    for (let vertex = 0; vertex < positions.count; vertex += 1) {
      const vertical = positions.getY(vertex);
      const taper = 0.08 + Math.abs(vertical) * 0.07;
      positions.setX(vertex, positions.getX(vertex) + (Math.random() - 0.5) * taper);
      positions.setZ(vertex, positions.getZ(vertex) + (Math.random() - 0.5) * taper);
    }
    positions.needsUpdate = true;
    geometry.computeVertexNormals();
    const pillar = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({
        color: index === 1 ? "#25283a" : "#1a2030",
        emissive: index === 1 ? "#152338" : "#111a2a",
        emissiveIntensity: 0.38,
        roughness: 0.96,
        metalness: 0,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.82,
      })
    );
    pillar.position.set(x, y, -0.6);
    pillar.rotation.z = lean;
    group.add(pillar);

    const star = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 20, 16),
      new THREE.MeshBasicMaterial({ color: index === 1 ? "#edf5ff" : "#c8ddf5" })
    );
    star.position.set(x + lean * 0.4, 0.15, 0.05);
    group.add(star);
  });
}

function createPlanetTexture(THREE, baseColor, bandColor) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("A planetary texture could not be created.");
  const gradient = context.createLinearGradient(0, 0, 256, 128);
  gradient.addColorStop(0, "#10223d");
  gradient.addColorStop(0.48, baseColor);
  gradient.addColorStop(1, "#263251");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 256, 128);
  for (let index = 0; index < 14; index += 1) {
    const y = index * 10 + Math.random() * 6;
    context.fillStyle = `${bandColor}${index % 2 ? "50" : "28"}`;
    context.fillRect(0, y, 256, 2 + Math.random() * 5);
  }
  for (let index = 0; index < 28; index += 1) {
    context.fillStyle = "rgba(225, 238, 255, 0.22)";
    context.beginPath();
    context.ellipse(Math.random() * 256, Math.random() * 128, 4 + Math.random() * 15, 1 + Math.random() * 3, 0, 0, Math.PI * 2);
    context.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function buildSolarStage(THREE, group) {
  const sunMaterial = new THREE.MeshBasicMaterial({
    color: "#fff2c6",
    transparent: true,
    opacity: 0.98,
  });
  const sun = new THREE.Mesh(new THREE.SphereGeometry(0.72, 40, 32), sunMaterial);
  group.add(sun);
  const light = new THREE.PointLight("#b5dfff", 3.2, 24);
  light.position.set(-1.5, 1.5, 4);
  group.add(light);

  const planets = [];
  [
    { radius: 1.7, size: 0.18, color: "#527ca2", bands: "#a4ced3", speed: 0.4 },
    { radius: 2.55, size: 0.27, color: "#a37b63", bands: "#edc690", speed: -0.26 },
    { radius: 3.45, size: 0.38, color: "#608b9e", bands: "#d8c6a9", speed: 0.17, ringed: true },
    { radius: 4.45, size: 0.3, color: "#836995", bands: "#d5b9df", speed: -0.11 },
  ].forEach((spec, index) => {
    const orbit = new THREE.Mesh(
      new THREE.TorusGeometry(spec.radius, 0.006, 6, 128),
      new THREE.MeshBasicMaterial({
        color: index % 2 ? "#a78bfa" : "#72bdf2",
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    orbit.rotation.x = 0.22;
    group.add(orbit);

    const orbitGroup = new THREE.Group();
    const planet = new THREE.Mesh(
      new THREE.SphereGeometry(spec.size, 32, 24),
      new THREE.MeshStandardMaterial({
        map: createPlanetTexture(THREE, spec.color, spec.bands),
        roughness: 0.74,
        metalness: 0.08,
      })
    );
    planet.position.set(spec.radius, 0, 0);
    orbitGroup.add(planet);
    if (spec.ringed) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(spec.size * 1.56, spec.size * 0.12, 8, 64),
        new THREE.MeshBasicMaterial({
          color: "#d8c2ef",
          transparent: true,
          opacity: 0.68,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      ring.rotation.x = 0.24;
      planet.add(ring);
    }
    group.add(orbitGroup);
    planets.push({ orbitGroup, planet, speed: spec.speed, phase: index * 0.78 });
  });
  group.userData.planets = planets;
}

function buildGalaxyCore(THREE, group) {
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 24, 18),
    new THREE.MeshBasicMaterial({ color: "#e5e2d9" })
  );
  group.add(core);
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.46, 0.012, 8, 96),
    new THREE.MeshBasicMaterial({
      color: "#a9b5c8",
      transparent: true,
      opacity: 0.18,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  halo.rotation.x = 0.32;
  group.add(halo);
  return { core, halo };
}

function buildBlackHole(THREE, group) {
  const blackHole = new THREE.Group();
  const shadow = new THREE.Mesh(
    new THREE.SphereGeometry(0.58, 40, 32),
    new THREE.MeshBasicMaterial({ color: "#010208" })
  );
  blackHole.add(shadow);
  const disk = new THREE.Mesh(
    new THREE.TorusGeometry(1.13, 0.16, 16, 120),
    new THREE.MeshBasicMaterial({
      color: "#f59e76",
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  disk.rotation.x = 0.42;
  blackHole.add(disk);
  const innerDisk = new THREE.Mesh(
    new THREE.TorusGeometry(0.86, 0.065, 12, 120),
    new THREE.MeshBasicMaterial({
      color: "#a7e4ff",
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  innerDisk.rotation.x = 0.42;
  blackHole.add(innerDisk);
  const lensing = new THREE.Mesh(
    new THREE.TorusGeometry(0.92, 0.035, 10, 120),
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 0.55 },
      },
      vertexShader: `
        uniform float uTime;
        varying vec2 vUv;
        varying float vLensing;
        void main() {
          float warp = sin(uv.x * 31.0 + uTime * 0.72) * 0.045
            + sin(uv.x * 13.0 - uTime * 0.48) * 0.025;
          vec3 bentPosition = position + normal * warp;
          vec4 viewPosition = modelViewMatrix * vec4(bentPosition, 1.0);
          gl_Position = projectionMatrix * viewPosition;
          vUv = uv;
          vLensing = 0.5 + 0.5 * sin(uv.x * 22.0 + uTime * 0.9);
        }
      `,
      fragmentShader: `
        uniform float uIntensity;
        varying vec2 vUv;
        varying float vLensing;
        void main() {
          float edge = 1.0 - smoothstep(0.28, 0.5, abs(vUv.y - 0.5));
          vec3 cool = vec3(0.28, 0.62, 1.0);
          vec3 warm = vec3(1.0, 0.68, 0.42);
          vec3 color = mix(cool, warm, smoothstep(0.18, 0.88, vUv.x));
          float alpha = (0.32 + vLensing * 0.68) * edge * uIntensity;
          gl_FragColor = vec4(color, alpha);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  blackHole.add(lensing);
  group.add(blackHole);
  blackHole.scale.setScalar(0.4);
  blackHole.visible = false;
  return { group: blackHole, disk, innerDisk, lensing };
}

function buildCollectionBodies(THREE, collectionGroup) {
  return COLLECTIBLES.map((item, index) => {
    const body = new THREE.Group();
    body.name = `celestial-${item.kind}`;
    body.userData.specimenKind = item.kind;
    body.userData.layout = COLLECTION_LAYOUT[index];
    body.userData.spinSpeed = index % 2 ? -0.12 : 0.16;
    body.visible = false;

    if (item.kind === "star") {
      makeRimLitSphere(THREE, body, 0.23, "#e5edf6", "#9fdcff");
      addDiffractionSpikes(THREE, body, "#dcecff", 0.45);
    } else if (item.kind === "binary") {
      const orbit = new THREE.Mesh(
        new THREE.TorusGeometry(0.39, 0.006, 5, 96),
        new THREE.MeshBasicMaterial({
          color: "#b2c9e6",
          transparent: true,
          opacity: 0.35,
          depthWrite: false,
        })
      );
      orbit.rotation.x = 0.58;
      body.add(orbit);
      const amber = new THREE.Group();
      const blue = new THREE.Group();
      amber.position.x = -0.19;
      blue.position.x = 0.19;
      makeRimLitSphere(THREE, amber, 0.16, "#ffe2a6", "#ffb858");
      makeRimLitSphere(THREE, blue, 0.13, "#e5f4ff", "#6dbfff");
      addDiffractionSpikes(THREE, amber, "#ffd486", 0.3);
      addDiffractionSpikes(THREE, blue, "#a8ddff", 0.24);
      body.add(amber, blue);
    } else if (item.kind === "constellation") {
      const positions = [];
      const colors = [];
      for (let point = 0; point < 140; point += 1) {
        const angle = Math.random() * Math.PI * 2;
        const radius = Math.sqrt(Math.random()) * 0.48;
        positions.push(
          Math.cos(angle) * radius,
          Math.sin(angle) * radius * 0.72,
          (Math.random() - 0.5) * 0.12
        );
        const color = new THREE.Color(Math.random() < 0.24 ? "#76baff" : "#f1f5fb");
        colors.push(color.r, color.g, color.b);
      }
      const clusterGeometry = new THREE.BufferGeometry();
      clusterGeometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      clusterGeometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
      body.add(new THREE.Points(
        clusterGeometry,
        new THREE.PointsMaterial({
          size: 0.055,
          sizeAttenuation: true,
          vertexColors: true,
          transparent: true,
          opacity: 0.92,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      ));
      body.add(new THREE.Mesh(
        new THREE.SphereGeometry(0.49, 24, 16),
        new THREE.MeshBasicMaterial({
          color: "#5b84ad",
          transparent: true,
          opacity: 0.06,
          depthWrite: false,
        })
      ));
    } else if (item.kind === "nebula" || item.kind === "planetary-nebula") {
      const points = [];
      const colors = [];
      for (let point = 0; point < 640; point += 1) {
        const angle = Math.random() * Math.PI * 2;
        const radius = 0.35 + Math.random() * 0.25;
        points.push(
          Math.cos(angle) * radius * 1.2,
          Math.sin(angle) * radius * 0.75,
          (Math.random() - 0.5) * 0.14
        );
        const color = new THREE.Color(Math.random() < 0.52 ? "#ea7fae" : "#63d9c3");
        colors.push(color.r, color.g, color.b);
      }
      const gasGeometry = new THREE.BufferGeometry();
      gasGeometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
      gasGeometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
      body.add(new THREE.Points(
        gasGeometry,
        new THREE.PointsMaterial({
          size: 0.065,
          sizeAttenuation: true,
          vertexColors: true,
          transparent: true,
          opacity: 0.56,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      ));
      const cavity = new THREE.Mesh(
        new THREE.SphereGeometry(0.23, 28, 20),
        new THREE.MeshBasicMaterial({ color: "#02040a" })
      );
      body.add(cavity);
      addRimLight(THREE, cavity, 0.26, "#a56c98");
    } else if (item.kind === "black-hole") {
      const disk = new THREE.Mesh(
        new THREE.TorusGeometry(0.38, 0.1, 10, 72),
        new THREE.MeshBasicMaterial({
          color: "#77d9f5",
          transparent: true,
          opacity: 0.82,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      disk.rotation.x = 0.42;
      disk.rotation.y = -0.18;
      body.add(disk);
      const horizon = new THREE.Mesh(
        new THREE.SphereGeometry(0.2, 24, 18),
        new THREE.MeshBasicMaterial({ color: "#02040a" })
      );
      body.add(horizon);
      addRimLight(THREE, horizon, 0.28, "#bd91ff");
    } else {
      const texture = item.kind === "moon"
        ? createPlanetTexture(THREE, "#626d7a", "#b2b8be")
        : item.kind === "ringed-planet"
          ? createPlanetTexture(THREE, "#6f6875", "#bba78f")
          : createPlanetTexture(THREE, "#4e7182", "#a9c2c3");
      const radius = item.kind === "moon" ? 0.24 : item.kind === "ringed-planet" ? 0.31 : 0.27;
      const sphere = makeRimLitSphere(THREE, body, radius, "#dce8f1", "#a9d8f6", texture);
      if (item.kind === "ringed-planet") {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(radius * 1.52, radius * 0.1, 8, 64),
          new THREE.MeshStandardMaterial({
            color: "#a8a4a0",
            roughness: 0.82,
            metalness: 0.04,
            transparent: true,
            opacity: 0.72,
            side: THREE.DoubleSide,
          })
        );
        ring.rotation.x = 0.38;
        sphere.add(ring);
      }
      if (item.kind === "moon") {
        [
          [-0.08, 0.05, 0.216, 0.034],
          [0.09, -0.07, 0.22, 0.024],
          [0.01, 0.12, 0.2, 0.017],
          [-0.13, -0.1, 0.19, 0.014],
        ].forEach(([x, y, z, size]) => {
          const crater = new THREE.Mesh(
            new THREE.CircleGeometry(size, 12),
            new THREE.MeshBasicMaterial({ color: "#2c3542", transparent: true, opacity: 0.38 })
          );
          crater.position.set(x, y, z);
          sphere.add(crater);
        });
        const shadowedHemisphere = new THREE.Mesh(
          new THREE.SphereGeometry(radius * 1.02, 32, 24),
          new THREE.MeshBasicMaterial({ color: "#02040a" })
        );
        shadowedHemisphere.position.set(radius * 0.72, 0, radius * 0.62);
        body.add(shadowedHemisphere);
      }
    }

    if (item.kind === "galaxy") {
      const spiralGeometry = new THREE.BufferGeometry();
      const spiralPositions = [];
      const spiralColors = [];
      for (let point = 0; point < 1500; point += 1) {
        const arm = point % 3;
        const radius = 0.06 + Math.pow(Math.random(), 0.74) * 0.68;
        const angle = (arm / 3) * Math.PI * 2 + radius * 5.4 + (Math.random() - 0.5) * 0.52;
        spiralPositions.push(
          Math.cos(angle) * radius,
          Math.sin(angle) * radius * 0.62,
          (Math.random() - 0.5) * 0.055
        );
        const color = new THREE.Color(
          point % 9 === 0 ? "#f09ac8" : point % 2 ? "#4f9fea" : "#a8b8ec"
        );
        spiralColors.push(color.r, color.g, color.b);
      }
      spiralGeometry.setAttribute("position", new THREE.Float32BufferAttribute(spiralPositions, 3));
      spiralGeometry.setAttribute("color", new THREE.Float32BufferAttribute(spiralColors, 3));
      const spiral = new THREE.Points(
        spiralGeometry,
        new THREE.PointsMaterial({
          size: 0.045,
          sizeAttenuation: true,
          vertexColors: true,
          transparent: true,
          opacity: 0.82,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      body.add(spiral);
      const core = new THREE.Mesh(
        new THREE.SphereGeometry(0.065, 20, 16),
        new THREE.MeshBasicMaterial({ color: "#fff1bd" })
      );
      body.add(core);
      addRimLight(THREE, core, 0.12, "#ffd48a");
    }

    body.children.forEach((object) => {
      object.visible = false;
    });
    const fallbackSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.58, 24, 18),
      new THREE.MeshStandardMaterial({
        color: item.kind === "black-hole" ? "#68718c" : "#8fa8c8",
        roughness: 0.84,
        metalness: 0.02,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      })
    );
    body.add(fallbackSphere);
    const hitRadius = 1.6;
    body.userData.hitRadius = hitRadius;
    body.userData.fallbackObjects = [fallbackSphere];
    if (CELESTIAL_IMAGE_BY_KIND[item.kind]) {
      const imagePlaneSize = 3.2;
      const imageMaterial = new THREE.ShaderMaterial({
        uniforms: {
          uImage: { value: null },
          uOpacity: { value: 1 },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform sampler2D uImage;
          uniform float uOpacity;
          varying vec2 vUv;
          void main() {
            vec4 image = texture2D(uImage, vUv);
            float radius = length((vUv - 0.5) * 2.0);
            float feather = 1.0 - smoothstep(0.68, 1.0, radius);
            gl_FragColor = vec4(image.rgb, image.a * feather * uOpacity);
            #include <colorspace_fragment>
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const imagePlane = new THREE.Mesh(
        new THREE.PlaneGeometry(imagePlaneSize, imagePlaneSize),
        imageMaterial
      );
      imagePlane.visible = false;
      imagePlane.renderOrder = 10;
      body.userData.imagePlane = imagePlane;
      body.userData.imageMaterial = imageMaterial;
      body.add(imagePlane);
    }
    body.add(new THREE.Mesh(
      new THREE.SphereGeometry(hitRadius, 16, 12),
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        colorWrite: false,
        depthWrite: false,
      })
    ));
    collectionGroup.add(body);
    return body;
  });
}

function loadCollectionImage(renderer, body, item) {
  const imagePath = CELESTIAL_IMAGE_BY_KIND[item.kind];
  if (!imagePath || body.userData.imageLoadStarted) return;
  body.userData.imageLoadStarted = true;
  const THREE = window.THREE;
  const imageUrl = new URL(imagePath, document.baseURI).href;
  new THREE.TextureLoader().load(
    imageUrl,
    (texture) => {
      if (!renderer.three) {
        texture.dispose();
        return;
      }
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = Math.min(4, renderer.three.webgl.capabilities.getMaxAnisotropy());
      body.userData.imageMaterial.uniforms.uImage.value = texture;
      body.userData.imageMaterial.uniforms.uOpacity.value =
        body.userData.heroOpacity ?? 1;
      body.userData.imagePlane.visible = true;
      body.userData.fallbackObjects.forEach((object) => {
        object.visible = false;
      });
      if (renderer.isVisible) drawScene(renderer);
    },
    undefined,
    (error) => reportCelestialImageFailure(imagePath, error)
  );
}

function reportCelestialImageFailure(imagePath, error = null) {
  if (failedCelestialImages.has(imagePath)) return;
  failedCelestialImages.add(imagePath);
  console.warn(
    `Celestial image ${imagePath} could not be loaded; procedural artwork remains active.`,
    error || ""
  );
}

function addDiffractionSpikes(THREE, parent, color, radius) {
  const positions = [
    -radius, 0, 0, radius, 0, 0,
    0, -radius, 0, 0, radius, 0,
    -radius * 0.32, -radius * 0.32, 0, radius * 0.32, radius * 0.32, 0,
    -radius * 0.32, radius * 0.32, 0, radius * 0.32, -radius * 0.32, 0,
  ];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  parent.add(new THREE.LineSegments(
    geometry,
    new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    })
  ));
}

function makeRimLitSphere(THREE, group, radius, color, rimColor, texture = null) {
  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 32, 24),
    new THREE.MeshStandardMaterial({
      map: texture,
      color,
      roughness: 0.78,
      metalness: 0.06,
    })
  );
  group.add(sphere);
  addRimLight(THREE, sphere, radius * 1.07, rimColor);
  return sphere;
}

function addRimLight(THREE, parent, radius, color) {
  const material = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) } },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewDirection;
      void main() {
        vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDirection = normalize(-viewPosition.xyz);
        gl_Position = projectionMatrix * viewPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying vec3 vNormal;
      varying vec3 vViewDirection;
      void main() {
        float fresnel = pow(1.0 - max(dot(normalize(vNormal), normalize(vViewDirection)), 0.0), 2.3);
        float alpha = smoothstep(0.08, 0.9, fresnel) * 0.44;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    side: THREE.BackSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const rim = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 24), material);
  parent.add(rim);
  return rim;
}

function updateWebGLUniverse(renderer, sessions) {
  if (!renderer.three) return;
  const weights = Object.fromEntries(
    Object.keys(SUBJECT_COLORS).map((subject) => [subject, 0])
  );
  sessions.forEach((session) => {
    if (Object.hasOwn(weights, session.subject)) {
      weights[session.subject] += Math.max(1, session.durationMs || 0);
    }
  });
  const total = Object.values(weights).reduce((sum, weight) => sum + weight, 0);
  if (total === 0) Object.keys(weights).forEach((subject) => { weights[subject] = 1; });
  renderer.three.subjectWeights = weights;
  applySubjectColors(renderer.three.starField, weights);

  const THREE = window.THREE;
  const positions = [];
  const colors = [];
  const sizes = [];
  const phases = [];
  const opacities = [];
  renderer.sessionStars.forEach((star) => {
    star.threePosition = new THREE.Vector3((star.x - 0.5) * 8.2, (0.5 - star.y) * 4.5, 0.55);
    positions.push(...star.threePosition.toArray());
    const color = new THREE.Color(star.color.hex);
    colors.push(color.r, color.g, color.b);
    sizes.push(1);
    phases.push(star.phase);
    opacities.push(0.42);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("aSize", new THREE.Float32BufferAttribute(sizes, 1));
  geometry.setAttribute("aPhase", new THREE.Float32BufferAttribute(phases, 1));
  geometry.setAttribute("aOpacity", new THREE.Float32BufferAttribute(opacities, 1));
  renderer.three.sessionPoints.geometry.dispose();
  renderer.three.sessionPoints.geometry = geometry;

  const linePositions = [];
  const lineColors = [];
  renderer.sessionStars.slice(-4).forEach((star, index) => {
    const start = star.threePosition;
    const end = start.clone().add(new THREE.Vector3(0.12, -0.07, 0));
    linePositions.push(...start.toArray(), ...end.toArray());
    const color = new THREE.Color(star.color.hex);
    const opacity = 0.25 + index * 0.035;
    lineColors.push(
      color.r * opacity, color.g * opacity, color.b * opacity,
      color.r * opacity, color.g * opacity, color.b * opacity
    );
  });
  const lineGeometry = new THREE.BufferGeometry();
  lineGeometry.setAttribute("position", new THREE.Float32BufferAttribute(linePositions, 3));
  lineGeometry.setAttribute("color", new THREE.Float32BufferAttribute(lineColors, 3));
  renderer.three.sessionLines.geometry.dispose();
  renderer.three.sessionLines.geometry = lineGeometry;
}

function applySubjectColors(cloud, weights) {
  const subjects = Object.keys(SUBJECT_COLORS);
  const total = subjects.reduce((sum, subject) => sum + weights[subject], 0);
  const attribute = cloud.geometry.getAttribute("color");
  const colors = attribute.array;
  for (let index = 0; index < cloud.colorSeeds.length; index += 1) {
    const seed = cloud.colorSeeds[index];
    let color;
    let brightness;
    if (seed < 0.16) {
      let subjectIndex = subjects.length - 1;
      let threshold = ((seed * 6.25 * 0.61803398875) % 1) * total;
      for (let subject = 0; subject < subjects.length; subject += 1) {
        threshold -= weights[subjects[subject]];
        if (threshold <= 0) {
          subjectIndex = subject;
          break;
        }
      }
      color = new window.THREE.Color(SUBJECT_COLORS[subjects[subjectIndex]].hex);
      brightness = 0.48 + ((seed * 11) % 0.22);
    } else {
      color = new window.THREE.Color(seed > 0.78 ? "#c4d5e9" : "#eef2f6");
      brightness = 0.62 + (seed % 0.27);
    }
    const offset = index * 3;
    colors[offset] = color.r * brightness;
    colors[offset + 1] = color.g * brightness;
    colors[offset + 2] = color.b * brightness;
  }
  attribute.needsUpdate = true;
}

function updateRendererCollection(renderer, timeline, stageId, heroKind) {
  const unlocked = new Set(timeline.map((entry) => entry.stageId));
  renderer.unlockedCollectionKinds = new Set();
  COLLECTIBLES.forEach((item) => {
    if (!unlocked.has(item.unlockStageId)) return;
    renderer.unlockedCollectionKinds.add(item.kind);
  });
  const firstRender = renderer.heroStageId === null;
  renderer.heroStageId = stageId;
  setRendererHero(renderer, heroKind, !firstRender);
}

function setRendererHero(renderer, kind, animate) {
  if (!kind || !COLLECTIBLES.some((item) => item.kind === kind)) return;
  const previousKind = renderer.heroSpecimenKind;
  if (renderer.heroTransition) finishHeroTransition(renderer);
  if (previousKind === kind) {
    updateHeroBodyVisibility(renderer, kind, null);
    return;
  }
  renderer.heroSpecimenKind = kind;
  if (renderer.three) {
    renderer.three.targetFocus.set(0, 0, 0);
    renderer.three.focusedSpecimenKind = null;
    renderer.three.targetZoom = 11;
  }
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  renderer.heroTransition = previousKind && animate && !reducedMotion
    ? { from: previousKind, to: kind, startedAt: performance.now(), duration: 520 }
    : null;
  updateHeroBodyVisibility(renderer, kind, renderer.heroTransition?.from || null);
  if (renderer.three) {
    const body = renderer.three.collectionBodies.find(
      (specimen) => specimen.userData.specimenKind === kind
    );
    if (body) {
      const item = COLLECTIBLES.find((specimen) => specimen.kind === kind);
      loadCollectionImage(renderer, body, item);
      setBodyOpacity(body, renderer.heroTransition ? 0 : 1);
    }
    if (renderer.heroTransition) {
      const oldBody = renderer.three.collectionBodies.find(
        (specimen) => specimen.userData.specimenKind === renderer.heroTransition.from
      );
      if (oldBody) setBodyOpacity(oldBody, 1);
    }
  }
  drawScene(renderer);
  if (renderer.isVisible) scheduleStarfieldAnimation();
}

function updateHeroBodyVisibility(renderer, activeKind, previousKind) {
  if (!renderer.three) return;
  renderer.three.collectionBodies.forEach((body) => {
    body.visible = body.userData.specimenKind === activeKind ||
      body.userData.specimenKind === previousKind;
    body.position.set(0, 0, 0);
    body.scale.setScalar(1);
  });
}

function setBodyOpacity(body, opacity) {
  body.userData.heroOpacity = opacity;
  const imageMaterial = body.userData.imageMaterial;
  if (imageMaterial) imageMaterial.uniforms.uOpacity.value = opacity;
  body.userData.fallbackObjects.forEach((root) => {
    root.traverse((object) => {
      if (!object.material) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => {
        if (material.userData.heroBaseOpacity === undefined) {
          material.userData.heroBaseOpacity = material.opacity;
        }
        material.transparent = true;
        material.opacity = material.userData.heroBaseOpacity * opacity;
      });
    });
  });
}

function finishHeroTransition(renderer) {
  renderer.heroTransition = null;
  updateHeroBodyVisibility(renderer, renderer.heroSpecimenKind, null);
  if (renderer.three) {
    const body = renderer.three.collectionBodies.find(
      (specimen) => specimen.userData.specimenKind === renderer.heroSpecimenKind
    );
    if (body) setBodyOpacity(body, 1);
  }
}

function updateHeroTransition(renderer, timestamp) {
  const transition = renderer.heroTransition;
  if (!transition || !renderer.three) return;
  const progress = Math.min(1, (timestamp - transition.startedAt) / transition.duration);
  const oldBody = renderer.three.collectionBodies.find(
    (body) => body.userData.specimenKind === transition.from
  );
  const newBody = renderer.three.collectionBodies.find(
    (body) => body.userData.specimenKind === transition.to
  );
  if (oldBody) setBodyOpacity(oldBody, 1 - progress);
  if (newBody) setBodyOpacity(newBody, progress);
  if (progress >= 1) finishHeroTransition(renderer);
}

function findCollectionBody(renderer, clientX, clientY) {
  const bounds = renderer.scene.getBoundingClientRect();
  if (bounds.width <= 0 || bounds.height <= 0) return null;
  if (!renderer.three) {
    const distance = Math.hypot(
      clientX - bounds.left - bounds.width / 2,
      clientY - bounds.top - bounds.height / 2
    );
    return distance <= Math.min(bounds.width, bounds.height) * 0.24
      ? renderer.heroSpecimenKind
      : null;
  }
  const universe = renderer.three;
  universe.pointer.set(
    ((clientX - bounds.left) / bounds.width) * 2 - 1,
    -((clientY - bounds.top) / bounds.height) * 2 + 1
  );
  universe.raycaster.setFromCamera(universe.pointer, universe.camera);
  const intersections = universe.raycaster.intersectObjects(universe.collectionBodies, true);
  for (const intersection of intersections) {
    let object = intersection.object;
    while (object && !object.userData.specimenKind) object = object.parent;
    if (object?.visible) return object.userData.specimenKind;
  }
  return null;
}

function drawThreeScene(renderer, timestamp) {
  const universe = renderer.three;
  const { width, height } = renderer.scene.getBoundingClientRect();
  if (!universe || width <= 0 || height <= 0) return;
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
  if (
    universe.lastWidth !== width ||
    universe.lastHeight !== height ||
    renderer.canvas.width !== Math.round(width * pixelRatio) ||
    renderer.canvas.height !== Math.round(height * pixelRatio)
  ) {
    universe.webgl.setPixelRatio(pixelRatio);
    universe.webgl.setSize(width, height, false);
    universe.camera.aspect = width / height;
    universe.camera.updateProjectionMatrix();
    arrangeCollectionBodies(renderer);
    universe.lastWidth = width;
    universe.lastHeight = height;
  }
  const elapsed = Math.max(0, Math.min(0.1, (timestamp - universe.lastRenderedAt) / 1000));
  universe.lastRenderedAt = timestamp;
  const time = timestamp / 1000;
  universe.particleMaterial.uniforms.uTime.value = time;
  universe.world.rotation.x += (universe.targetRotationX - universe.world.rotation.x) * 0.08;
  universe.world.rotation.y += (universe.targetRotationY - universe.world.rotation.y) * 0.035;
  if (!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
    universe.world.rotation.y += elapsed * 0.016;
    universe.collectionGroup.rotation.z += elapsed * 0.012;
    universe.collectionBodies.forEach((body) => {
      if (body.visible) body.rotation.y += body.userData.spinSpeed * elapsed;
    });
  }
  universe.world.updateMatrixWorld(true);
  universe.focus.lerp(universe.targetFocus, 0.14);
  universe.cameraDistance += (universe.targetZoom - universe.cameraDistance) * 0.14;
  universe.camera.position.set(
    universe.focus.x,
    universe.focus.y,
    universe.focus.z + universe.cameraDistance
  );
  universe.camera.lookAt(universe.focus);
  universe.camera.updateMatrixWorld();
  updateHeroTransition(renderer, timestamp);
  const bodyWorldQuaternion = new window.THREE.Quaternion();
  universe.collectionBodies.forEach((body) => {
    const imagePlane = body.userData.imagePlane;
    if (!imagePlane?.visible) return;
    body.getWorldQuaternion(bodyWorldQuaternion);
    imagePlane.quaternion.copy(
      bodyWorldQuaternion.invert().multiply(universe.camera.quaternion)
    );
  });
  universe.world.updateMatrixWorld(true);
  renderer.sessionStars.forEach((star) => {
    if (!star.threePosition) return;
    const projected = universe.world.localToWorld(star.threePosition.clone()).project(universe.camera);
    star.screenX = (projected.x * 0.5 + 0.5) * width;
    star.screenY = (-projected.y * 0.5 + 0.5) * height;
  });
  universe.webgl.render(universe.scene, universe.camera);
}

function drawScene(renderer, timestamp = performance.now()) {
  if (renderer.three) {
    drawThreeScene(renderer, timestamp);
    return;
  }
  const { scene, canvas, context, richness, sessionStars } = renderer;
  const { width, height } = scene.getBoundingClientRect();
  if (width <= 0 || height <= 0) return;

  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  const pixelWidth = Math.round(width * pixelRatio);
  const pixelHeight = Math.round(height * pixelRatio);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  advanceParallax(renderer);
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.clearRect(0, 0, width, height);
  context.fillStyle = "#02040a";
  context.fillRect(0, 0, width, height);
  drawDust(context, width, height, renderer.richness, 0, 0);
  const sceneScale = Math.min(width, height);
  drawSessionConstellation(
    context,
    width,
    height,
    sessionStars,
    richness,
    timestamp,
    renderer.parallaxX * sceneScale * 0.04,
    renderer.parallaxY * sceneScale * 0.04,
    getActiveStarIndex(renderer)
  );
  drawCanvasHero(context, renderer, width, height, timestamp);
}

function drawCanvasHero(context, renderer, width, height, timestamp) {
  const transition = renderer.heroTransition;
  if (!transition) {
    drawCanvasHeroKind(context, renderer.heroSpecimenKind, 1, width, height);
    return;
  }
  const progress = Math.min(1, (timestamp - transition.startedAt) / transition.duration);
  drawCanvasHeroKind(context, transition.from, 1 - progress, width, height);
  drawCanvasHeroKind(context, transition.to, progress, width, height);
  if (progress >= 1) renderer.heroTransition = null;
}

function drawCanvasHeroKind(context, kind, opacity, width, height) {
  const item = COLLECTIBLES.find((specimen) => specimen.kind === kind);
  if (!item || opacity <= 0) return;
  const image = getCanvasCelestialImage(item);
  const size = Math.min(width, height) * 0.46;
  context.save();
  context.globalAlpha = opacity;
  context.globalCompositeOperation = "screen";
  if (image) {
    context.drawImage(image, (width - size) / 2, (height - size) / 2, size, size);
  } else {
    const radius = size * 0.22;
    const glow = context.createRadialGradient(
      width / 2,
      height / 2,
      radius * 0.12,
      width / 2,
      height / 2,
      radius
    );
    glow.addColorStop(0, "rgba(224, 238, 255, 0.62)");
    glow.addColorStop(0.58, "rgba(126, 158, 199, 0.22)");
    glow.addColorStop(1, "rgba(72, 100, 146, 0)");
    context.fillStyle = glow;
    context.beginPath();
    context.arc(width / 2, height / 2, radius, 0, Math.PI * 2);
    context.fill();
  }
  context.restore();
}

function drawCanvasCollectionBodies(context, renderer, width, height) {
  const scale = Math.max(11, Math.min(34, Math.min(width, height) * 0.065));
  COLLECTIBLES.forEach((item, index) => {
    if (!renderer.unlockedCollectionKinds.has(item.kind)) return;
    const [x, y] = COLLECTION_LAYOUT[index];
    const imageCanvas = getCanvasCelestialImage(item);
    context.save();
    context.translate(x * width, y * height);
    context.scale(scale / 28, scale / 28);
    context.globalCompositeOperation = "lighter";

    if (imageCanvas) {
      context.drawImage(imageCanvas, -25, -25, 50, 50);
    } else if (item.kind === "star") {
      drawCanvasStar(context, 0, 0, 14, "#dceeff", "#ffffff");
    } else if (item.kind === "binary") {
      context.save();
      context.rotate(-0.3);
      context.strokeStyle = "rgba(174, 202, 232, 0.34)";
      context.lineWidth = 0.7;
      context.beginPath();
      context.ellipse(0, 0, 25, 12, 0, 0, Math.PI * 2);
      context.stroke();
      context.restore();
      drawCanvasStar(context, -9, 0, 8, "#ffc970", "#fff3d8");
      drawCanvasStar(context, 10, 0, 6, "#83caff", "#f0f8ff");
    } else if (item.kind === "constellation") {
      for (let point = 0; point < 90; point += 1) {
        const angle = point * 2.399963;
        const distance = Math.sqrt((point + 1) / 90) * 20;
        context.globalAlpha = 0.36 + ((point * 17) % 62) / 100;
        context.fillStyle = point % 5 === 0 ? "#70baff" : "#eef5ff";
        context.beginPath();
        context.arc(
          Math.cos(angle) * distance,
          Math.sin(angle) * distance * 0.72,
          point % 13 === 0 ? 1.15 : 0.55,
          0,
          Math.PI * 2
        );
        context.fill();
      }
    } else if (item.kind === "nebula" || item.kind === "planetary-nebula") {
      context.strokeStyle = "rgba(225, 93, 161, 0.44)";
      context.lineWidth = 5;
      context.beginPath();
      context.ellipse(0, 0, 22, 12, -0.3, 0.1, Math.PI * 1.9);
      context.stroke();
      context.strokeStyle = "rgba(80, 212, 188, 0.44)";
      context.lineWidth = 3;
      context.beginPath();
      context.ellipse(0, 0, 17, 18, 0.4, Math.PI * 0.9, Math.PI * 2.1);
      context.stroke();
      context.globalCompositeOperation = "source-over";
      context.fillStyle = "#02040a";
      context.beginPath();
      context.ellipse(0, 0, 8, 6.5, 0, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = "#f3a5cc";
      for (let point = 0; point < 12; point += 1) {
        const angle = point * 2.4;
        context.beginPath();
        context.arc(Math.cos(angle) * 16, Math.sin(angle) * 10, 0.65, 0, Math.PI * 2);
        context.fill();
      }
    } else if (item.kind === "moon") {
      const moon = context.createRadialGradient(-7, -8, 2, 0, 0, 19);
      moon.addColorStop(0, "#f5f7f5");
      moon.addColorStop(0.68, "#b4c0c8");
      moon.addColorStop(1, "#596573");
      context.fillStyle = moon;
      context.beginPath();
      context.arc(0, 0, 18, 0, Math.PI * 2);
      context.fill();
      context.globalCompositeOperation = "source-over";
      context.fillStyle = "#02040a";
      context.beginPath();
      context.arc(9, -1, 18, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = "rgba(225, 234, 241, 0.72)";
      [[-7, -6, 1.2], [-9, 5, 0.8], [-3, 10, 0.7]].forEach(([cx, cy, radius]) => {
        context.beginPath();
        context.arc(cx, cy, radius, 0, Math.PI * 2);
        context.fill();
      });
    } else if (item.kind === "planet" || item.kind === "ringed-planet") {
      if (item.kind === "ringed-planet") {
        context.strokeStyle = "rgba(199, 205, 217, 0.65)";
        context.lineWidth = 1.4;
        context.beginPath();
        context.ellipse(0, 0, 25, 8, -0.32, 0, Math.PI * 2);
        context.stroke();
      }
      const planet = context.createRadialGradient(-8, -9, 1, 0, 0, 17);
      planet.addColorStop(0, item.kind === "planet" ? "#b5dce7" : "#d1c1ad");
      planet.addColorStop(0.52, item.kind === "planet" ? "#426b83" : "#776e78");
      planet.addColorStop(1, "#111b2b");
      context.fillStyle = planet;
      context.beginPath();
      context.arc(0, 0, 16, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = "rgba(221, 231, 238, 0.32)";
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(-12, -4);
      context.quadraticCurveTo(0, -7, 12, -3);
      context.moveTo(-13, 4);
      context.quadraticCurveTo(0, 1, 12, 5);
      context.stroke();
      if (item.kind === "ringed-planet") {
        context.strokeStyle = "rgba(222, 209, 195, 0.9)";
        context.lineWidth = 0.8;
        context.beginPath();
        context.ellipse(0, 0, 25, 8, -0.32, 0, Math.PI * 2);
        context.stroke();
      }
    } else if (item.kind === "galaxy") {
      for (let arm = 0; arm < 3; arm += 1) {
        context.beginPath();
        for (let point = 0; point <= 40; point += 1) {
          const radius = 2 + point * 0.48;
          const angle = arm * ((Math.PI * 2) / 3) + point * 0.14;
          const px = Math.cos(angle) * radius;
          const py = Math.sin(angle) * radius * 0.62;
          if (point === 0) context.moveTo(px, py);
          else context.lineTo(px, py);
        }
        context.strokeStyle = arm === 1 ? "rgba(92, 161, 238, 0.8)" : "rgba(169, 127, 224, 0.74)";
        context.lineWidth = 1.6;
        context.stroke();
      }
      context.fillStyle = "#fff1bd";
      context.beginPath();
      context.arc(0, 0, 2.3, 0, Math.PI * 2);
      context.fill();
    } else if (item.kind === "black-hole") {
      context.strokeStyle = "rgba(119, 217, 245, 0.82)";
      context.lineWidth = 3;
      context.beginPath();
      context.ellipse(0, 0, 22, 8, -0.3, 0, Math.PI * 2);
      context.stroke();
      context.fillStyle = "#02040a";
      context.beginPath();
      context.arc(0, 0, 11, 0, Math.PI * 2);
      context.fill();
    }

    if (renderer.focusedSpecimenKind === item.kind) {
      context.globalCompositeOperation = "source-over";
      context.strokeStyle = "rgba(196, 232, 255, 0.72)";
      context.lineWidth = 0.8;
      context.beginPath();
      context.arc(0, 0, 26, 0, Math.PI * 2);
      context.stroke();
    }
    context.restore();
  });
}

function getCanvasCelestialImage(item) {
  const imagePath = CELESTIAL_IMAGE_BY_KIND[item.kind];
  if (!imagePath) return null;
  let entry = canvasCelestialImages.get(item.kind);
  if (!entry) {
    entry = { canvas: null, status: "loading" };
    canvasCelestialImages.set(item.kind, entry);
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d");
      if (!context) {
        entry.status = "failed";
        reportCelestialImageFailure(imagePath);
        return;
      }
      context.drawImage(image, 0, 0);
      context.globalCompositeOperation = "destination-in";
      const radius = Math.max(canvas.width, canvas.height) * 0.72;
      const feather = context.createRadialGradient(
        canvas.width / 2,
        canvas.height / 2,
        radius * 0.76,
        canvas.width / 2,
        canvas.height / 2,
        radius
      );
      feather.addColorStop(0, "rgba(255, 255, 255, 1)");
      feather.addColorStop(0.72, "rgba(255, 255, 255, 0.94)");
      feather.addColorStop(1, "rgba(255, 255, 255, 0)");
      context.fillStyle = feather;
      context.fillRect(0, 0, canvas.width, canvas.height);
      entry.canvas = canvas;
      entry.status = "loaded";
      sceneRenderers.forEach((renderer) => {
        if (!renderer.three && renderer.isVisible) drawScene(renderer);
      });
    };
    image.onerror = (error) => {
      entry.status = "failed";
      reportCelestialImageFailure(imagePath, error);
    };
    image.src = new URL(imagePath, document.baseURI).href;
  }
  return entry.status === "loaded" ? entry.canvas : null;
}

function drawCanvasStar(context, x, y, radius, rimColor, coreColor) {
  const glow = context.createRadialGradient(x, y, 0, x, y, radius * 1.8);
  glow.addColorStop(0, coreColor);
  glow.addColorStop(0.18, rimColor);
  glow.addColorStop(0.52, "rgba(112, 184, 255, 0.24)");
  glow.addColorStop(1, "rgba(112, 184, 255, 0)");
  context.fillStyle = glow;
  context.beginPath();
  context.arc(x, y, radius * 1.8, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = rimColor;
  context.lineWidth = 0.65;
  context.beginPath();
  context.moveTo(x - radius * 1.8, y);
  context.lineTo(x + radius * 1.8, y);
  context.moveTo(x, y - radius * 1.8);
  context.lineTo(x, y + radius * 1.8);
  context.stroke();
  context.fillStyle = coreColor;
  context.beginPath();
  context.arc(x, y, Math.max(1.2, radius * 0.22), 0, Math.PI * 2);
  context.fill();
}

function scheduleStarfieldAnimation() {
  if (
    animationFrameId !== null ||
    document.visibilityState === "hidden" ||
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ||
    typeof window.requestAnimationFrame !== "function" ||
    !sceneRenderers.some(
      (renderer) =>
        needsSceneAnimation(renderer) &&
        isSceneVisible(renderer)
    )
  ) {
    return;
  }
  animationFrameId = window.requestAnimationFrame(animateStarfields);
}

function animateStarfields(timestamp) {
  animationFrameId = null;
  if (document.visibilityState === "hidden") return;

  if (timestamp - lastAnimationFrameAt >= 1000 / 24) {
    sceneRenderers.forEach((renderer) => {
      if (needsSceneAnimation(renderer) && isSceneVisible(renderer)) {
        drawScene(renderer, timestamp);
      }
    });
    lastAnimationFrameAt = timestamp;
  }
  scheduleStarfieldAnimation();
}

function handleVisibilityChange() {
  if (document.visibilityState === "hidden") {
    if (animationFrameId !== null) {
      window.cancelAnimationFrame(animationFrameId);
      animationFrameId = null;
    }
    lastAnimationFrameAt = 0;
    return;
  }
  scheduleStarfieldAnimation();
}

function isSceneVisible(renderer) {
  if (typeof IntersectionObserver !== "undefined") return renderer.isVisible;
  const bounds = renderer.scene.getBoundingClientRect();
  return bounds.width > 0 && bounds.height > 0;
}

function stopSceneLoopsWhenIdle() {
  if (document.visibilityState === "hidden" || sceneRenderers.some(isSceneVisible)) return;
  if (animationFrameId !== null) {
    window.cancelAnimationFrame(animationFrameId);
    animationFrameId = null;
  }
  lastAnimationFrameAt = 0;
}

function createSessionStars(sessions) {
  return sessions
    .filter(
      (session) =>
        Number.isFinite(session.durationMs) &&
        session.durationMs >= 0 &&
        Number.isFinite(session.startedAt) &&
        SUBJECT_COLORS[session.subject]
    )
    .sort((first, second) => first.startedAt - second.startedAt)
    .map((session) => {
      const id = String(session.id);
      const xSeed = hashSessionId(id);
      const ySeed = hashSessionId(`${id}:y`);
      return {
        id,
        subject: session.subject,
        durationMs: session.durationMs,
        startedAt: session.startedAt,
        x: 0.06 + (xSeed / 0xffffffff) * 0.88,
        y: 0.08 + (ySeed / 0xffffffff) * 0.82,
        phase: (hashSessionId(`${id}:phase`) / 0xffffffff) * Math.PI * 2,
        color: SUBJECT_COLORS[session.subject],
        size: 1.2 + Math.min(1.5, Math.sqrt(session.durationMs / HOURS_IN_MS) * 0.32),
      };
    });
}

function handleScenePointerMove(renderer, event) {
  if (renderer.pointerPositions.has(event.pointerId)) {
    renderer.pointerPositions.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (renderer.pointerPositions.size >= 2 && renderer.three) {
      const [first, second] = [...renderer.pointerPositions.values()];
      const distance = Math.hypot(first.x - second.x, first.y - second.y);
      const center = { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
      if (renderer.pinchDistance > 0) {
        renderer.three.targetZoom = Math.max(
          4,
          Math.min(24, renderer.three.targetZoom * (renderer.pinchDistance / distance))
        );
        const scale = renderer.three.cameraDistance / Math.max(1, renderer.scene.clientHeight);
        renderer.three.targetFocus.x -= (center.x - renderer.pinchCenter.x) * scale;
        renderer.three.targetFocus.y += (center.y - renderer.pinchCenter.y) * scale;
      }
      renderer.pinchDistance = distance;
      renderer.pinchCenter = center;
      renderer.drag = null;
      renderer.three.focusedSpecimenKind = null;
      drawScene(renderer);
      scheduleStarfieldAnimation();
      return;
    }
  }
  if (renderer.drag && renderer.drag.pointerId === event.pointerId) {
    const deltaX = event.clientX - renderer.drag.startX;
    const deltaY = event.clientY - renderer.drag.startY;
    if (Math.hypot(deltaX, deltaY) > 5) {
      renderer.drag.moved = true;
      renderer.pinnedStarIndex = -1;
      renderer.hoveredStarIndex = -1;
      hideSessionTooltip(renderer);
    }
    if (renderer.three) {
      if (renderer.drag.isPan) {
        const scale = renderer.three.cameraDistance / Math.max(1, renderer.scene.clientHeight);
        renderer.three.targetFocus.set(
          renderer.drag.focus.x - deltaX * scale,
          renderer.drag.focus.y + deltaY * scale,
          renderer.drag.focus.z
        );
        renderer.three.focusedSpecimenKind = null;
      } else {
        renderer.three.targetRotationY = renderer.drag.rotationY + deltaX * 0.006;
        renderer.three.targetRotationX = Math.max(
          -0.85,
          Math.min(0.85, renderer.drag.rotationX + deltaY * 0.004)
        );
      }
    } else {
      setPointerParallax(renderer, event.clientX, event.clientY);
    }
    scheduleStarfieldAnimation();
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      drawScene(renderer);
    }
    return;
  }
  if (renderer.three) drawScene(renderer);
  if (renderer.three && event.pointerType !== "touch") {
    const specimenKind = findCollectionBody(renderer, event.clientX, event.clientY);
    renderer.three.hoveredSpecimen = specimenKind;
    renderer.canvas.style.cursor = specimenKind ? "pointer" : "grab";
  }
  setPointerParallax(renderer, event.clientX, event.clientY);
  if (event.pointerType === "touch") {
    scheduleStarfieldAnimation();
    return;
  }

  renderer.pinnedStarIndex = -1;
  renderer.hoveredStarIndex = findSessionStarAt(renderer, event.clientX, event.clientY);
  if (renderer.hoveredStarIndex >= 0) {
    const bounds = renderer.scene.getBoundingClientRect();
    showSessionTooltip(
      renderer,
      renderer.hoveredStarIndex,
      event.clientX - bounds.left,
      event.clientY - bounds.top
    );
  } else {
    hideSessionTooltip(renderer);
  }
  scheduleStarfieldAnimation();
}

function handleScenePointerLeave(renderer, event) {
  if (event.pointerType === "touch" || renderer.drag) return;
  renderer.targetParallaxX = 0;
  renderer.targetParallaxY = 0;
  renderer.hoveredStarIndex = -1;
  if (renderer.three) {
    renderer.three.hoveredSpecimen = null;
    renderer.canvas.style.cursor = "grab";
  }
  if (renderer.pinnedStarIndex < 0) hideSessionTooltip(renderer);
  scheduleStarfieldAnimation();
}

function handleScenePointerDown(renderer, event) {
  if (event.target.closest("[data-sky-ui], [data-sky-inspector], [data-sky-quick-jumps]")) return;
  renderer.pointerPositions.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (renderer.three) {
    renderer.scene.setPointerCapture(event.pointerId);
    if (renderer.pointerPositions.size > 1) {
      const [first, second] = [...renderer.pointerPositions.values()];
      renderer.pinchDistance = Math.hypot(first.x - second.x, first.y - second.y);
      renderer.pinchCenter = {
        x: (first.x + second.x) / 2,
        y: (first.y + second.y) / 2,
      };
      renderer.drag = null;
      return;
    }
    renderer.drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      rotationX: renderer.three.targetRotationX,
      rotationY: renderer.three.targetRotationY,
      isPan: event.shiftKey || event.button === 2,
      focus: renderer.three.targetFocus.clone(),
      moved: false,
    };
  } else {
    renderer.drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    };
    setPointerParallax(renderer, event.clientX, event.clientY);
  }
  renderer.hoveredStarIndex = -1;
  scheduleStarfieldAnimation();
}

function handleScenePointerUp(renderer, event) {
  renderer.pointerPositions.delete(event.pointerId);
  if (renderer.pinchDistance > 0) {
    renderer.pinchDistance = 0;
    renderer.pinchCenter = null;
    renderer.drag = null;
    if (renderer.scene.hasPointerCapture(event.pointerId)) {
      renderer.scene.releasePointerCapture(event.pointerId);
    }
    return;
  }
  if (!renderer.drag || renderer.drag.pointerId !== event.pointerId) return;
  const { moved } = renderer.drag;
  renderer.drag = null;
  if (renderer.scene.hasPointerCapture(event.pointerId)) {
    renderer.scene.releasePointerCapture(event.pointerId);
  }
  if (!moved) {
    if (renderer.three) drawScene(renderer);
    const specimenKind = findCollectionBody(renderer, event.clientX, event.clientY);
    if (specimenKind) {
      const item = COLLECTIBLES.find((specimen) => specimen.kind === specimenKind);
      renderer.pinnedStarIndex = -1;
      renderer.hoveredStarIndex = -1;
      hideSessionTooltip(renderer);
      focusCelestialInStage(item);
      return;
    }
    renderer.pinnedStarIndex = findSessionStarAt(renderer, event.clientX, event.clientY);
  }
  renderer.hoveredStarIndex = -1;
  if (renderer.pinnedStarIndex >= 0) {
    const position = getSessionStarScreenPosition(renderer, renderer.pinnedStarIndex);
    showSessionTooltip(
      renderer,
      renderer.pinnedStarIndex,
      position.x,
      position.y
    );
  } else {
    hideSessionTooltip(renderer);
  }
  scheduleStarfieldAnimation();
}

function handleSceneWheel(renderer, event) {
  if (!renderer.three || event.target.closest("[data-sky-ui], [data-sky-inspector], [data-sky-quick-jumps]")) {
    return;
  }
  event.preventDefault();
  renderer.three.targetZoom = Math.max(
    4,
    Math.min(24, renderer.three.targetZoom * Math.exp(event.deltaY * 0.0012))
  );
  renderer.three.focusedSpecimenKind = null;
  scheduleStarfieldAnimation();
}

function setPointerParallax(renderer, clientX, clientY) {
  const bounds = renderer.scene.getBoundingClientRect();
  if (bounds.width <= 0 || bounds.height <= 0) return;
  renderer.targetParallaxX = Math.max(
    -1,
    Math.min(1, ((clientX - bounds.left) / bounds.width - 0.5) * 2)
  );
  renderer.targetParallaxY = Math.max(
    -1,
    Math.min(1, ((clientY - bounds.top) / bounds.height - 0.5) * 2)
  );
}

function handleDeviceOrientation(event) {
  if (!Number.isFinite(event.gamma) || !Number.isFinite(event.beta)) return;
  const x = Math.max(-1, Math.min(1, event.gamma / 35));
  const y = Math.max(-1, Math.min(1, (event.beta - 45) / 40));
  sceneRenderers.forEach((renderer) => {
    if (renderer.three) {
      renderer.three.targetRotationY = x * 0.45;
      renderer.three.targetRotationX = y * 0.35;
    } else {
      renderer.targetParallaxX = x;
      renderer.targetParallaxY = y;
    }
  });
  scheduleStarfieldAnimation();
}

function findSessionStarAt(renderer, clientX, clientY) {
  const bounds = renderer.scene.getBoundingClientRect();
  const x = clientX - bounds.left;
  const y = clientY - bounds.top;
  const shift = Math.min(bounds.width, bounds.height) * 0.04;
  let closestIndex = -1;
  let closestDistance = Infinity;

  renderer.sessionStars.forEach((star, index) => {
    const starX = renderer.three
      ? star.screenX
      : star.x * bounds.width + renderer.parallaxX * shift;
    const starY = renderer.three
      ? star.screenY
      : star.y * bounds.height + renderer.parallaxY * shift;
    const distance = Math.hypot(x - starX, y - starY);
    const hitRadius = Math.max(12, star.size * 2 + 8);
    if (distance <= hitRadius && distance < closestDistance) {
      closestIndex = index;
      closestDistance = distance;
    }
  });
  return closestIndex;
}

function getSessionStarScreenPosition(renderer, index) {
  const star = renderer.sessionStars[index];
  if (renderer.three && Number.isFinite(star?.screenX) && Number.isFinite(star?.screenY)) {
    return { x: star.screenX, y: star.screenY };
  }
  const bounds = renderer.scene.getBoundingClientRect();
  return {
    x: (star?.x || 0) * bounds.width +
      renderer.parallaxX * Math.min(bounds.width, bounds.height) * 0.04,
    y: (star?.y || 0) * bounds.height +
      renderer.parallaxY * Math.min(bounds.width, bounds.height) * 0.04,
  };
}

function showSessionTooltip(renderer, index, x, y) {
  const star = renderer.sessionStars[index];
  if (!star) return;
  const bounds = renderer.scene.getBoundingClientRect();
  const date = STAR_DATE_FORMATTER.format(new Date(star.startedAt));
  const tooltipText =
    `${star.subject} · ${formatStarDuration(star.durationMs)} · ${date}`;
  if (renderer.tooltip.textContent !== tooltipText) {
    renderer.tooltip.textContent = tooltipText;
  }
  renderer.tooltip.hidden = false;

  const left = Math.max(8, Math.min(x + 12, bounds.width - renderer.tooltip.offsetWidth - 8));
  const preferredTop = y - renderer.tooltip.offsetHeight - 12;
  const top = preferredTop >= 8
    ? preferredTop
    : Math.min(bounds.height - renderer.tooltip.offsetHeight - 8, y + 18);
  renderer.tooltip.style.left = `${left}px`;
  renderer.tooltip.style.top = `${Math.max(8, top)}px`;
}

function hideSessionTooltip(renderer) {
  renderer.tooltip.hidden = true;
}

function getActiveStarIndex(renderer) {
  return renderer.pinnedStarIndex >= 0
    ? renderer.pinnedStarIndex
    : renderer.hoveredStarIndex;
}

function formatStarDuration(durationMs) {
  const totalMinutes = Math.floor(Math.max(0, durationMs) / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
}

function advanceParallax(renderer) {
  renderer.parallaxX += (renderer.targetParallaxX - renderer.parallaxX) * 0.14;
  renderer.parallaxY += (renderer.targetParallaxY - renderer.parallaxY) * 0.14;
  if (Math.abs(renderer.targetParallaxX - renderer.parallaxX) < 0.001) {
    renderer.parallaxX = renderer.targetParallaxX;
  }
  if (Math.abs(renderer.targetParallaxY - renderer.parallaxY) < 0.001) {
    renderer.parallaxY = renderer.targetParallaxY;
  }
}

function needsSceneAnimation(renderer) {
  if (renderer.three) return true;
  return (
    renderer.heroTransition !== null ||
    renderer.sessionStars.length > 0 ||
    Math.abs(renderer.targetParallaxX - renderer.parallaxX) >= 0.001 ||
    Math.abs(renderer.targetParallaxY - renderer.parallaxY) >= 0.001
  );
}

function getStaticLayers(renderer, width, height, pixelRatio) {
  const cached = renderer.staticLayers;
  if (
    cached &&
    cached.width === width &&
    cached.height === height &&
    cached.pixelRatio === pixelRatio &&
    cached.richness === renderer.richness
  ) {
    return cached;
  }

  const createLayer = (drawLayer) => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("The universe visual could not be rendered.");
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    drawLayer(context);
    return canvas;
  };
  const layers = {
    width,
    height,
    pixelRatio,
    richness: renderer.richness,
    nebula: createLayer((context) =>
      drawNebula(context, width, height, renderer.richness, 0, 0)
    ),
    dust: createLayer((context) =>
      drawDust(context, width, height, renderer.richness, 0, 0)
    ),
    orbits: createLayer((context) =>
      drawOrbits(context, width, height, renderer.richness, 0, 0)
    ),
  };
  renderer.staticLayers = layers;
  return layers;
}

function handleSessionCompleted(event) {
  const sessionId = event.detail?.sessionId;
  if (!sessionId) return;
  if (sceneRenderers.some((renderer) =>
    renderer.sessionStars.some((star) => star.id === String(sessionId))
  )) scheduleStarfieldAnimation();
}

function hashSessionId(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash = Math.imul(hash ^ value.charCodeAt(index), 16777619);
  }
  return hash >>> 0;
}

function drawNebula(context, width, height, richness, offsetX, offsetY) {
  context.save();
  context.translate(width * 0.5 + offsetX, height * 0.5 + offsetY);
  context.rotate(-0.49);
  context.globalCompositeOperation = "screen";
  NEBULA_DUST.forEach((dust) => {
    context.globalAlpha = dust.alpha * (0.74 + richness * 0.18);
    context.fillStyle = dust.tint;
    context.fillRect(
      dust.along * width,
      dust.across * height,
      dust.size,
      dust.size
    );
  });
  context.globalCompositeOperation = "source-over";
  const lane = context.createLinearGradient(0, -height * 0.05, 0, height * 0.05);
  lane.addColorStop(0, "rgba(2, 4, 10, 0)");
  lane.addColorStop(0.42, "rgba(2, 4, 10, 0.2)");
  lane.addColorStop(0.5, "rgba(1, 3, 8, 0.4)");
  lane.addColorStop(0.58, "rgba(2, 4, 10, 0.2)");
  lane.addColorStop(1, "rgba(2, 4, 10, 0)");
  context.fillStyle = lane;
  context.fillRect(-width * 0.72, -height * 0.05, width * 1.44, height * 0.1);
  context.restore();
}

function drawDust(context, width, height, richness, offsetX, offsetY) {
  DUST_STARS.forEach((star) => {
    const x = star.x * width + offsetX;
    const y = star.y * height + offsetY;
    context.globalAlpha = star.alpha;
    context.fillStyle = star.tint;
    context.fillRect(Math.round(x), Math.round(y), 1, 1);
  });
  context.globalAlpha = 1;
}

function drawOrbits(context, width, height, richness, offsetX, offsetY) {
  const centerX = width * 0.5 + offsetX;
  const centerY = height * 0.53 + offsetY;
  const orbitOpacity = 0.012 + richness * 0.035;
  context.save();
  context.translate(centerX, centerY);
  context.globalAlpha = orbitOpacity;
  context.lineWidth = Math.max(0.6, Math.min(width, height) / 500);
  context.strokeStyle = "rgba(180, 196, 220, 0.58)";
  context.beginPath();
  context.ellipse(0, 0, width * 0.31, height * 0.28, -0.23, 0, Math.PI * 2);
  context.stroke();
  context.rotate(0.72);
  context.globalAlpha = orbitOpacity * 0.7;
  context.strokeStyle = "rgba(150, 163, 190, 0.5)";
  context.beginPath();
  context.ellipse(0, 0, width * 0.39, height * 0.19, 0, 0, Math.PI * 2);
  context.stroke();
  context.restore();
}

function drawSessionConstellation(
  context,
  width,
  height,
  stars,
  richness,
  timestamp,
  offsetX,
  offsetY,
  activeStarIndex
) {
  stars.slice(-4).forEach((star) => {
    const startX = star.x * width + offsetX;
    const startY = star.y * height + offsetY;
    context.save();
    context.globalAlpha = 0.25;
    context.strokeStyle = star.color.hex;
    context.lineWidth = 0.6;
    context.lineCap = "round";
    context.beginPath();
    context.moveTo(startX, startY);
    context.lineTo(startX + 8, startY - 4);
    context.stroke();
    context.restore();
  });

  stars.forEach((star, index) => {
    const isActive = index === activeStarIndex;
    const x = star.x * width + offsetX;
    const y = star.y * height + offsetY;
    const twinkle =
      0.92 + ((Math.sin(timestamp / 2100 + star.phase) + 1) / 2) * 0.08;
    context.save();
    context.globalAlpha = (isActive ? 0.5 : 0.3 + richness * 0.15) * twinkle;
    context.fillStyle = star.color.hex;
    context.fillRect(Math.round(x), Math.round(y), 1, 1);
    context.restore();
  });
}

function drawConstellationThread(
  context,
  width,
  height,
  previous,
  star,
  richness,
  offsetX,
  offsetY,
  highlighted
) {
  const startX = previous.x * width + offsetX;
  const startY = previous.y * height + offsetY;
  const endX = star.x * width + offsetX;
  const endY = star.y * height + offsetY;
  const gradient = context.createLinearGradient(startX, startY, endX, endY);
  gradient.addColorStop(0, `rgba(${previous.color.rgb}, 0)`);
  gradient.addColorStop(0.5, `rgba(${star.color.rgb}, ${highlighted ? 0.45 : 0.3})`);
  gradient.addColorStop(1, `rgba(${star.color.rgb}, 0)`);
  context.save();
  context.globalAlpha = 0.25;
  context.lineWidth = 0.6;
  context.strokeStyle = gradient;
  context.beginPath();
  context.moveTo(startX, startY);
  context.lineTo(endX, endY);
  context.stroke();
  context.restore();
}

function createDustStars() {
  let seed = 48271;
  const next = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  return Array.from({ length: 800 }, () => ({
    x: next(),
    y: next(),
    alpha: 0.3 + next() * 0.55,
    tint: next() > 0.82 ? "#b9c8ff" : "#e7efff",
  }));
}

function createNebulaDust() {
  let seed = 193721;
  const next = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const palette = [
    "76, 91, 123",
    "99, 91, 130",
    "83, 112, 132",
    "64, 104, 96",
  ];
  return Array.from({ length: 2400 }, () => ({
    along: (next() + next() - 1) * 0.82,
    across: (next() + next() + next() - 1.5) * 0.2,
    size: 0.4 + next() * 0.75,
    alpha: 0.04 + next() * 0.09,
    tint: `rgb(${palette[Math.floor(next() * palette.length)]})`,
  }));
}

function savePostcard() {
  postcardElements.button.disabled = true;
  postcardElements.feedback.textContent = "Preparing your postcard…";
  postcardElements.feedback.hidden = false;

  try {
    const data = loadTimerData();
    const progress = getUniverseProgress(getLifetimeFocusMs(data.completedSessions));
    const streakSessions = data.activeSession
      ? [...data.completedSessions, data.activeSession]
      : data.completedSessions;
    const currentStreak = getStreakStats(streakSessions, Date.now()).currentDays;
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1350;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("The postcard canvas could not be created.");
    drawPostcard(context, progress, currentStreak, createSessionStars(data.completedSessions));

    canvas.toBlob((blob) => {
      try {
        if (!blob) throw new Error("The postcard image could not be encoded.");
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = "aether-universe-postcard.png";
        link.hidden = true;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        postcardElements.feedback.textContent =
          "Postcard saved as aether-universe-postcard.png.";
        postcardElements.feedback.hidden = false;
      } catch (error) {
        reportPostcardError(error);
      } finally {
        postcardElements.button.disabled = false;
      }
    }, "image/png");
  } catch (error) {
    reportPostcardError(error);
  }
}

function reportPostcardError(error) {
  console.error(error);
  postcardElements.button.disabled = false;
  postcardElements.feedback.textContent = `The postcard could not be saved: ${error.message}`;
  postcardElements.feedback.hidden = false;
}

function drawPostcard(context, progress, currentStreak, stars) {
  const width = 1080;
  const height = 1350;
  const background = context.createLinearGradient(0, 0, width, height);
  background.addColorStop(0, "#08111f");
  background.addColorStop(0.55, "#0b1427");
  background.addColorStop(1, "#080d1a");
  context.fillStyle = background;
  context.fillRect(0, 0, width, height);

  drawPostcardNebula(context, width, height);
  DUST_STARS.slice(0, 130).forEach((star) => {
    context.globalAlpha = star.alpha * 0.42;
    context.fillStyle = star.tint;
    context.beginPath();
    context.arc(star.x * width, star.y * height, star.size, 0, Math.PI * 2);
    context.fill();
  });
  context.globalAlpha = 1;

  context.fillStyle = "#eef4ff";
  context.font = "700 27px system-ui, sans-serif";
  context.fillText("A E T H E R", 86, 104);
  context.fillStyle = "#8190ab";
  context.font = "500 14px system-ui, sans-serif";
  context.fillText("FOCUS, MADE VISIBLE", 86, 133);
  context.fillStyle = "rgba(191, 207, 235, 0.22)";
  context.fillRect(86, 164, 908, 1);

  context.fillStyle = "#91a1bd";
  context.font = "600 15px system-ui, sans-serif";
  context.fillText("YOUR UNIVERSE", 88, 226);
  context.fillStyle = "#f1f5ff";
  context.font = "600 72px system-ui, sans-serif";
  context.fillText(progress.stage.name, 84, 316);

  context.fillStyle = "#91a1bd";
  context.font = "500 15px system-ui, sans-serif";
  context.fillText("LIFETIME FOCUS", 88, 393);
  context.fillStyle = "#eaf3ff";
  context.font = "600 88px system-ui, sans-serif";
  context.fillText(`${formatHours(progress.totalFocusHours)} h`, 82, 490);
  context.fillStyle = "#8f9bb3";
  context.font = "400 17px system-ui, sans-serif";
  context.fillText("One session at a time.", 90, 526);

  context.fillStyle = "rgba(255, 255, 255, 0.035)";
  context.fillRect(86, 574, 908, 116);
  context.strokeStyle = "rgba(184, 204, 239, 0.14)";
  context.lineWidth = 1;
  context.strokeRect(86, 574, 908, 116);
  context.fillStyle = "#8f9bb3";
  context.font = "600 13px system-ui, sans-serif";
  context.fillText("CURRENT STREAK", 118, 619);
  context.fillStyle = "#eaf3ff";
  context.font = "600 35px system-ui, sans-serif";
  context.fillText(`${currentStreak} ${currentStreak === 1 ? "day" : "days"}`, 118, 663);

  context.fillStyle = "#91a1bd";
  context.font = "600 14px system-ui, sans-serif";
  context.fillText("YOUR SESSION CONSTELLATION", 88, 763);
  drawPostcardStarMap(context, stars.slice(-24));
  if (stars.length === 0) {
    context.fillStyle = "#8f9bb3";
    context.font = "400 16px system-ui, sans-serif";
    context.fillText("Your first completed session will light the way.", 88, 1002);
  }

  const legend = Object.entries(SUBJECT_COLORS);
  legend.forEach(([subject, color], index) => {
    const x = 88 + index * 232;
    context.fillStyle = color.hex;
    context.beginPath();
    context.arc(x + 4, 1194, 4, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#a7b4ca";
    context.font = "500 13px system-ui, sans-serif";
    context.fillText(subject.toUpperCase(), x + 18, 1199);
  });
  context.fillStyle = "rgba(191, 207, 235, 0.18)";
  context.fillRect(86, 1240, 908, 1);
  context.fillStyle = "#77849c";
  context.font = "400 13px system-ui, sans-serif";
  context.fillText("AETHER  ·  YOUR FOCUS, YOUR UNIVERSE", 88, 1275);
}

function drawPostcardNebula(context, width, height) {
  const clouds = [
    { x: 0.22, y: 0.19, radius: 330, color: "57, 48, 142", alpha: 0.22 },
    { x: 0.76, y: 0.35, radius: 290, color: "17, 116, 158", alpha: 0.17 },
    { x: 0.63, y: 0.77, radius: 260, color: "118, 62, 174", alpha: 0.19 },
  ];
  context.save();
  context.globalCompositeOperation = "lighter";
  clouds.forEach(({ x, y, radius, color, alpha }, index) => {
    const centerX = x * width;
    const centerY = y * height;
    context.save();
    context.translate(centerX, centerY);
    context.rotate(index % 2 === 0 ? -0.24 : 0.28);
    context.scale(radius, radius * 0.58);
    const gradient = context.createRadialGradient(0, 0, 0, 0, 0, 1);
    gradient.addColorStop(0, `rgba(${color}, ${alpha})`);
    gradient.addColorStop(0.48, `rgba(${color}, ${alpha * 0.35})`);
    gradient.addColorStop(1, `rgba(${color}, 0)`);
    context.fillStyle = gradient;
    context.fillRect(-1, -1, 2, 2);
    context.restore();
  });
  context.restore();
}

function drawPostcardStarMap(context, stars) {
  const recentStars = stars.slice(-5);
  context.save();
  context.globalAlpha = 0.55;
  context.lineWidth = 1;
  recentStars.slice(1).forEach((star, index) => {
    const previous = recentStars[index];
    const startX = 100 + previous.x * 880;
    const startY = 820 + previous.y * 300;
    const endX = 100 + star.x * 880;
    const endY = 820 + star.y * 300;
    const gradient = context.createLinearGradient(startX, startY, endX, endY);
    gradient.addColorStop(0, `rgba(${previous.color.rgb}, 0)`);
    gradient.addColorStop(0.5, "rgba(192, 210, 255, 0.6)");
    gradient.addColorStop(1, `rgba(${star.color.rgb}, 0)`);
    context.strokeStyle = gradient;
    context.beginPath();
    context.moveTo(startX, startY);
    context.lineTo(endX, endY);
    context.stroke();
  });
  context.restore();

  stars.forEach((star) => {
    const x = 100 + star.x * 880;
    const y = 820 + star.y * 300;
    const radius = 9 + star.size * 2.5;
    const glow = context.createRadialGradient(x, y, 0, x, y, radius);
    glow.addColorStop(0, `rgba(${star.color.rgb}, 0.72)`);
    glow.addColorStop(0.32, `rgba(${star.color.rgb}, 0.24)`);
    glow.addColorStop(1, `rgba(${star.color.rgb}, 0)`);
    context.fillStyle = glow;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = star.color.hex;
    context.beginPath();
    context.arc(x, y, 2 + star.size, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#f5f8ff";
    context.beginPath();
    context.arc(x, y, 1.7, 0, Math.PI * 2);
    context.fill();
  });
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

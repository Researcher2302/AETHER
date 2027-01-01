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
const postcardElements = {
  button: document.getElementById("save-postcard-button"),
  feedback: document.getElementById("postcard-feedback"),
};
const sceneRenderers = [];
const DUST_STARS = createDustStars();
let sceneResizeObserver = null;
let sceneIntersectionObserver = null;
let animationFrameId = null;
let lastAnimationFrameAt = 0;
let shootingStarTimerId = null;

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
          scheduleShootingStar();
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
          scheduleShootingStar();
        }
      });
    });
    scenes.forEach((scene) => sceneResizeObserver.observe(scene));
  } else {
    window.addEventListener("resize", () => {
      sceneRenderers.forEach((renderer) => drawScene(renderer));
      scheduleStarfieldAnimation();
      scheduleShootingStar();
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

  renderUniverse();
  scheduleShootingStar();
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
        }
        const sessionStars = createSessionStars(data.completedSessions);
        renderer.sessionStars = sessionStars;
        renderer.hoveredStarIndex = renderer.sessionStars.findIndex(
          (star) => star.id === hoveredId
        );
        renderer.pinnedStarIndex = renderer.sessionStars.findIndex(
          (star) => star.id === pinnedId
        );
        const activeStarIndex = getActiveStarIndex(renderer);
        if (activeStarIndex >= 0) {
          const activeStar = renderer.sessionStars[activeStarIndex];
          const sceneBounds = scene.getBoundingClientRect();
          showSessionTooltip(
            renderer,
            activeStarIndex,
            activeStar.x * sceneBounds.width +
              renderer.parallaxX * Math.min(sceneBounds.width, sceneBounds.height) * 0.04,
            activeStar.y * sceneBounds.height +
              renderer.parallaxY * Math.min(sceneBounds.width, sceneBounds.height) * 0.04
          );
        } else {
          hideSessionTooltip(renderer);
        }
        drawScene(renderer);
        scheduleStarfieldAnimation();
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
  const tooltip = document.createElement("div");
  tooltip.className = "cosmic-star-tooltip";
  tooltip.setAttribute("role", "status");
  tooltip.setAttribute("aria-live", "polite");
  tooltip.hidden = true;
  scene.replaceChildren(canvas, tooltip);
  scene.setAttribute("role", "group");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("The universe visual could not be rendered.");

  const renderer = {
    scene,
    canvas,
    context,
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
    shootingStars: [],
    shimmerParticles: [],
    nextShootingAt: performance.now() + 8000 + Math.random() * 9000,
  };
  scene.addEventListener("pointermove", (event) => handleScenePointerMove(renderer, event));
  scene.addEventListener("pointerleave", (event) => handleScenePointerLeave(renderer, event));
  scene.addEventListener("pointerdown", (event) => handleScenePointerDown(renderer, event));
  return renderer;
}

function drawScene(renderer, timestamp = performance.now()) {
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

  const sceneScale = Math.min(width, height);
  const staticLayers = getStaticLayers(renderer, width, height, pixelRatio);
  context.drawImage(
    staticLayers.nebula,
    renderer.parallaxX * sceneScale * 0.012,
    renderer.parallaxY * sceneScale * 0.012,
    width,
    height
  );
  context.drawImage(
    staticLayers.dust,
    renderer.parallaxX * sceneScale * 0.025,
    renderer.parallaxY * sceneScale * 0.025,
    width,
    height
  );
  context.drawImage(
    staticLayers.orbits,
    renderer.parallaxX * sceneScale * 0.016,
    renderer.parallaxY * sceneScale * 0.016,
    width,
    height
  );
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
  drawShootingStars(context, renderer, width, height, timestamp);
  drawShimmerParticles(context, renderer, width, height, timestamp);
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
    if (shootingStarTimerId !== null) {
      window.clearTimeout(shootingStarTimerId);
      shootingStarTimerId = null;
    }
    lastAnimationFrameAt = 0;
    return;
  }
  sceneRenderers.forEach((renderer) => {
    renderer.nextShootingAt = Math.max(
      renderer.nextShootingAt,
      performance.now() + 3000 + Math.random() * 5000
    );
  });
  scheduleStarfieldAnimation();
  scheduleShootingStar();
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
  if (shootingStarTimerId !== null) {
    window.clearTimeout(shootingStarTimerId);
    shootingStarTimerId = null;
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
  if (event.pointerType === "touch") return;
  renderer.targetParallaxX = 0;
  renderer.targetParallaxY = 0;
  renderer.hoveredStarIndex = -1;
  if (renderer.pinnedStarIndex < 0) hideSessionTooltip(renderer);
  scheduleStarfieldAnimation();
}

function handleScenePointerDown(renderer, event) {
  if (event.pointerType !== "touch" && event.pointerType !== "pen") return;
  setPointerParallax(renderer, event.clientX, event.clientY);
  renderer.pinnedStarIndex = findSessionStarAt(renderer, event.clientX, event.clientY);
  renderer.hoveredStarIndex = -1;
  if (renderer.pinnedStarIndex >= 0) {
    const bounds = renderer.scene.getBoundingClientRect();
    showSessionTooltip(
      renderer,
      renderer.pinnedStarIndex,
      event.clientX - bounds.left,
      event.clientY - bounds.top
    );
  } else {
    hideSessionTooltip(renderer);
  }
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
    renderer.targetParallaxX = x;
    renderer.targetParallaxY = y;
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
    const starX = star.x * bounds.width + renderer.parallaxX * shift;
    const starY = star.y * bounds.height + renderer.parallaxY * shift;
    const distance = Math.hypot(x - starX, y - starY);
    const hitRadius = Math.max(12, star.size * 2 + 8);
    if (distance <= hitRadius && distance < closestDistance) {
      closestIndex = index;
      closestDistance = distance;
    }
  });
  return closestIndex;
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
  return (
    renderer.sessionStars.length > 0 ||
    renderer.shootingStars.length > 0 ||
    renderer.shimmerParticles.length > 0 ||
    Math.abs(renderer.targetParallaxX - renderer.parallaxX) >= 0.001 ||
    Math.abs(renderer.targetParallaxY - renderer.parallaxY) >= 0.001
  );
}

function scheduleShootingStar() {
  if (
    shootingStarTimerId !== null ||
    document.visibilityState === "hidden" ||
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  ) {
    return;
  }
  const visibleRenderers = sceneRenderers.filter(
    isSceneVisible
  );
  if (visibleRenderers.length === 0) return;

  const nextShootingAt = Math.min(...visibleRenderers.map((renderer) => renderer.nextShootingAt));
  shootingStarTimerId = window.setTimeout(() => {
    shootingStarTimerId = null;
    if (document.visibilityState === "hidden") return;
    const now = performance.now();
    sceneRenderers.forEach((renderer) => {
      if (
        now < renderer.nextShootingAt ||
        !isSceneVisible(renderer)
      ) {
        return;
      }
      renderer.shootingStars.push({
        startedAt: now,
        duration: 900,
        startX: 0.08 + Math.random() * 0.45,
        startY: 0.08 + Math.random() * 0.4,
      });
      renderer.nextShootingAt = now + 12000 + Math.random() * 16000;
      scheduleStarfieldAnimation();
    });
    scheduleShootingStar();
  }, Math.max(0, nextShootingAt - performance.now()));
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
  const now = performance.now();
  sceneRenderers.forEach((renderer) => {
    const star = renderer.sessionStars.find((item) => item.id === sessionId);
    if (!star) return;
    for (let index = 0; index < 14; index += 1) {
      const angle = (Math.PI * 2 * index) / 14 + Math.random() * 0.16;
      const distance = 0.012 + Math.random() * 0.02;
      renderer.shimmerParticles.push({
        x: star.x,
        y: star.y,
        vx: Math.cos(angle) * distance,
        vy: Math.sin(angle) * distance,
        startedAt: now,
        duration: 780 + Math.random() * 300,
        color: star.color,
        size: 0.7 + Math.random() * 1.2,
      });
    }
    scheduleStarfieldAnimation();
  });
}

function hashSessionId(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash = Math.imul(hash ^ value.charCodeAt(index), 16777619);
  }
  return hash >>> 0;
}

function drawNebula(context, width, height, richness, offsetX, offsetY) {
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
    const centerX = width * x + offsetX;
    const centerY = height * y + offsetY;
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

function drawDust(context, width, height, richness, offsetX, offsetY) {
  const visibleCount = Math.round(68 + richness * (DUST_STARS.length - 68));
  DUST_STARS.slice(0, visibleCount).forEach((star) => {
    const x = star.x * width + offsetX;
    const y = star.y * height + offsetY;
    const radius = star.size * (0.85 + richness * 0.3);
    context.globalAlpha = star.alpha * (0.62 + richness * 0.32);
    context.fillStyle = star.tint;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
  });
  context.globalAlpha = 1;
}

function drawOrbits(context, width, height, richness, offsetX, offsetY) {
  const centerX = width * 0.5 + offsetX;
  const centerY = height * 0.53 + offsetY;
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
  const firstRecentIndex = Math.max(0, stars.length - 5);
  for (let index = firstRecentIndex + 1; index < stars.length; index += 1) {
    drawConstellationThread(
      context,
      width,
      height,
      stars[index - 1],
      stars[index],
      richness,
      offsetX,
      offsetY,
      activeStarIndex === index || activeStarIndex === index - 1
    );
  }
  if (activeStarIndex >= 0) {
    [activeStarIndex - 1, activeStarIndex].forEach((index) => {
      if (index < 0 || index >= stars.length - 1) return;
      if (index >= firstRecentIndex && index + 1 < stars.length) return;
      drawConstellationThread(
        context,
        width,
        height,
        stars[index],
        stars[index + 1],
        richness,
        offsetX,
        offsetY,
        true
      );
    });
  }

  const glowScale = Math.max(0.65, Math.min(1.4, Math.min(width, height) / 300));
  stars.forEach((star, index) => {
    const isActive = index === activeStarIndex;
    const x = star.x * width + offsetX;
    const y = star.y * height + offsetY;
    const twinkle =
      0.76 + ((Math.sin(timestamp / 760 + star.phase) + 1) / 2) * 0.24;
    const glowRadius = (7 + star.size * 3) * glowScale * twinkle * (isActive ? 1.5 : 1);
    const glow = context.createRadialGradient(
      x,
      y,
      0,
      x,
      y,
      glowRadius
    );
    glow.addColorStop(0, `rgba(${star.color.rgb}, 0.82)`);
    glow.addColorStop(0.3, `rgba(${star.color.rgb}, 0.27)`);
    glow.addColorStop(1, `rgba(${star.color.rgb}, 0)`);
    context.fillStyle = glow;
    context.beginPath();
    context.arc(x, y, glowRadius, 0, Math.PI * 2);
    context.fill();

    context.save();
    context.globalAlpha = (0.72 + richness * 0.28) * twinkle;
    context.shadowColor = star.color.hex;
    context.shadowBlur = 7 * glowScale * twinkle;
    context.fillStyle = star.color.hex;
    context.beginPath();
    context.arc(x, y, star.size * glowScale, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#f5f8ff";
    context.beginPath();
    context.arc(x, y, Math.max(0.65, star.size * 0.35), 0, Math.PI * 2);
    context.fill();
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
  gradient.addColorStop(0.5, `rgba(192, 210, 255, ${highlighted ? 0.82 : 0.42})`);
  gradient.addColorStop(1, `rgba(${star.color.rgb}, 0)`);
  context.save();
  context.globalAlpha = highlighted ? 0.95 : 0.18 + richness * 0.3;
  context.lineWidth = Math.max(
    highlighted ? 1 : 0.65,
    Math.min(width, height) / (highlighted ? 320 : 420)
  );
  context.strokeStyle = gradient;
  context.beginPath();
  context.moveTo(startX, startY);
  context.lineTo(endX, endY);
  context.stroke();
  context.restore();
}

function drawShootingStars(context, renderer, width, height, timestamp) {
  renderer.shootingStars = renderer.shootingStars.filter((star) => {
    const progress = (timestamp - star.startedAt) / star.duration;
    if (progress < 0 || progress >= 1) return false;

    const travel = Math.min(width, height) * 0.72 * progress;
    const headX = star.startX * width + travel;
    const headY = star.startY * height + travel * 0.52;
    const tailLength = Math.min(width, height) * 0.1;
    const tailX = headX - tailLength;
    const tailY = headY - tailLength * 0.52;
    const gradient = context.createLinearGradient(tailX, tailY, headX, headY);
    gradient.addColorStop(0, "rgba(194, 220, 255, 0)");
    gradient.addColorStop(0.72, "rgba(194, 220, 255, 0.36)");
    gradient.addColorStop(1, "rgba(241, 248, 255, 0.9)");

    context.save();
    context.globalAlpha = Math.sin(Math.PI * progress) * 0.72;
    context.globalCompositeOperation = "lighter";
    context.strokeStyle = gradient;
    context.lineWidth = 1;
    context.lineCap = "round";
    context.shadowColor = "rgba(182, 216, 255, 0.75)";
    context.shadowBlur = 8;
    context.beginPath();
    context.moveTo(tailX, tailY);
    context.lineTo(headX, headY);
    context.stroke();
    context.restore();
    return true;
  });
}

function drawShimmerParticles(context, renderer, width, height, timestamp) {
  const particles = [];
  renderer.shimmerParticles.forEach((particle) => {
    const progress = (timestamp - particle.startedAt) / particle.duration;
    if (progress < 0 || progress >= 1) return;
    particles.push(particle);
    const x = (particle.x + particle.vx * progress) * width +
      renderer.parallaxX * Math.min(width, height) * 0.04;
    const y = (particle.y + particle.vy * progress) * height +
      renderer.parallaxY * Math.min(width, height) * 0.04;
    const radius = Math.max(0.2, particle.size * (1 - progress));
    context.save();
    context.globalAlpha = (1 - progress) * 0.9;
    context.globalCompositeOperation = "lighter";
    context.fillStyle = particle.color.hex;
    context.shadowColor = particle.color.hex;
    context.shadowBlur = 8;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
    context.restore();
  });
  renderer.shimmerParticles = particles;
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

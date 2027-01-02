"use strict";

import { loadTimerData, saveTimerData } from "./storage.js";
import { getSessionIntervals, getStreakStats } from "./focus-stats.js";

const HOURS_IN_MS = 60 * 60 * 1000;
const STAGES = [
  { id: "first-light", name: "First Light", startHours: 0, targetHours: 5 },
  { id: "star-formation", name: "Star Formation", startHours: 5, targetHours: 15 },
  { id: "constellations", name: "Lunar Moon & Worlds", startHours: 15, targetHours: 50 },
  { id: "nebula", name: "Dancing Nebula & Spiral Galaxy", startHours: 50, targetHours: 120 },
  { id: "black-hole", name: "Relativistic Black Hole", startHours: 120, targetHours: 200 },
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
  { name: "Lunar Companion", type: "Moon", kind: "moon", unlockStageId: "constellations", description: "A quiet moon, carved by shadow and silver light, keeping watch over your growing system." },
  { name: "First Planet", type: "Planet", kind: "planet", unlockStageId: "constellations", description: "A world with its own atmosphere and seasons, circling the star at the heart of your system." },
  { name: "Ringed World", type: "Planet", kind: "ringed-planet", unlockStageId: "nebula", description: "A distant giant wrapped in rings of ice and dust: a small universe inside the larger one." },
  { name: "Spiral Galaxy", type: "Galaxy", kind: "galaxy", unlockStageId: "nebula", description: "A spiral island of stars, assembled from every subject and every session in your universe." },
  { name: "Relativistic Black Hole", type: "Black hole", kind: "black-hole", unlockStageId: "black-hole", description: "A dark horizon wrapped in a radiant accretion disk, revealed at the edge of your universe." },
];
function getStageHeroKind(stageId) {
  if (stageId === "black-hole") return "black-hole";
  if (stageId === "nebula") return "nebula";
  if (stageId === "constellations") return "moon";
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
  returnLive: document.querySelector("[data-sky-return-live]"),
  stageExplorer: document.querySelector("[data-stage-explorer]"),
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
const GALAXY_STARS = createGalaxyStars();
const FORMATION_STARS = createFormationStars();
let latestUniverseData = null;
let specimenFocusKind = null;
let sceneResizeObserver = null;
let sceneIntersectionObserver = null;
let animationFrameId = null;
let lastAnimationFrameAt = 0;
let selectedCelestialKind = null;
let lastHeroStageId = null;
let liveProgress = null;
let universeViewObserver = null;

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
  const stageRangeHours = stage.targetHours - stage.startHours;
  const progress = Math.min(
    1,
    Math.max(0, (totalFocusHours - stage.startHours) / stageRangeHours)
  );

  return {
    totalFocusMs: safeTotalMs,
    totalFocusHours,
    stage,
    nextStage,
    progress,
    stageProgress: progress,
    visualProgress: Math.min(1, totalFocusHours / 200),
    progressPercent: Math.round(progress * 100),
    hoursToNext: Math.max(0, stage.targetHours - totalFocusHours),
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
      scheduleStarfieldAnimation();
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

  universeViewObserver = new MutationObserver(() => {
    scheduleStarfieldAnimation();
    if (document.querySelector("#universe-view")?.hidden) {
      stopSceneLoopsWhenIdle();
    } else {
      sceneRenderers.forEach((renderer) => {
        if (isSceneVisible(renderer)) drawScene(renderer);
      });
      scheduleStarfieldAnimation();
    }
  });
  universeViewObserver.observe(document.querySelector("#universe-view"), {
    attributes: true,
    attributeFilter: ["hidden"],
  });
  window.addEventListener("aether:timer-data-changed", renderUniverse);
  window.addEventListener("aether:session-completed", handleSessionCompleted);
  window.addEventListener("storage", (event) => {
    if (event.key === "aether.timer.v1") renderUniverse();
  });
  document.addEventListener("visibilitychange", handleVisibilityChange);
  window.addEventListener("deviceorientation", handleDeviceOrientation, { passive: true });
  postcardElements.button.addEventListener("click", savePostcard);
  collectionElements.grid.addEventListener("click", handleCollectionClick);
  skyElements.returnLive.addEventListener("click", returnToLiveProgress);
  skyElements.stageExplorer.addEventListener("click", handleStagePreview);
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

  scheduleStarfieldAnimation();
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
    liveProgress = progress;
    const lifetimeText = formatLifetime(progress.totalFocusMs);
    const caption = progress.nextStage
      ? `${formatHours(progress.totalFocusHours - progress.stage.startHours)}h of ${progress.stage.targetHours - progress.stage.startHours}h to ${progress.nextStage.name}`
      : progress.stageProgress < 1
        ? `${formatHours(progress.totalFocusHours - progress.stage.startHours)}h of ${progress.stage.targetHours - progress.stage.startHours}h to full cosmic majesty`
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
      element.style.width = `${progress.stageProgress * 100}%`;
    });
    document.querySelectorAll("[data-universe-progress-track]").forEach((element) => {
      element.setAttribute("aria-valuenow", String(progress.stageProgress * 100));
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
      const renderer = sceneRenderers.find((item) => item.scene === scene);
      if (renderer) {
        const previewStageId =
          scene === skyElements.stage ? renderer.previewStageId : null;
        const visualStage = previewStageId
          ? STAGES.find((stage) => stage.id === previewStageId)
          : progress.stage;
        const visualStageProgress = previewStageId ? 1 : progress.stageProgress;
        applyStageEvolution(scene, visualStage, visualStageProgress, progress.totalFocusHours);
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
          renderer.sessionStars = createSessionStars(data.completedSessions);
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
          `${unlockedCount} celestial specimens unlocked. Tap a session star for details, or use the collection to preview a discovery.`
      );
    });
    renderTimeline(data.universeTimeline);
    renderCollection(data.universeTimeline, selectedCelestialKind);
    renderStageExplorer(data.universeTimeline, skyElements.stage.dataset.previewStage || "");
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

function createCelestialArtwork(item) {
  const canvas = document.createElement("canvas");
  canvas.className = "celestial-preview-canvas";
  canvas.width = 160;
  canvas.height = 120;
  canvas.setAttribute("aria-hidden", "true");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("The celestial preview could not be rendered.");
  drawCelestialPreview(context, item.kind, canvas.width, canvas.height);
  return canvas;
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

function renderStageExplorer(timeline, previewStageId) {
  const unlockedStages = new Set([STAGES[0].id, ...timeline.map((entry) => entry.stageId)]);
  skyElements.stageExplorer.replaceChildren();
  STAGES.filter((stage) => unlockedStages.has(stage.id)).forEach((stage) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "sky-stage-jump";
    button.dataset.stagePreview = stage.id;
    button.setAttribute("aria-pressed", String(stage.id === previewStageId));
    button.textContent = stage.name;
    button.setAttribute("aria-label", `Preview ${stage.name}`);
    skyElements.stageExplorer.appendChild(button);
  });
  skyElements.stageExplorer.hidden = skyElements.stageExplorer.childElementCount === 0;
}

function handleStagePreview(event) {
  const button = event.target.closest("[data-stage-preview]");
  const stage = STAGES.find((item) => item.id === button?.dataset.stagePreview);
  if (!stage) return;
  if (document.querySelector("#universe-view")?.hidden) {
    document.querySelector('[data-route="universe"]')?.click();
    window.setTimeout(() => previewFormation(stage), 180);
  } else {
    previewFormation(stage);
  }
}

function previewFormation(stage, item = null) {
  const renderer = sceneRenderers.find((entry) => entry.scene === skyElements.stage);
  if (!renderer) return;
  renderer.previewStageId = stage.id;
  renderer.focusedSpecimenKind = item?.kind || null;
  renderer.previewTransition = { startedAt: performance.now(), duration: 650 };
  skyElements.returnLive.hidden = false;
  if (item) {
    setHeroSelection(item.kind);
    showSkyInspector(item);
  } else {
    selectedCelestialKind = null;
    skyElements.inspector.hidden = true;
  }
  renderStageExplorer(latestUniverseData?.universeTimeline || [], stage.id);
  applyStageEvolution(skyElements.stage, stage, 1, liveProgress?.totalFocusHours || 0);
  drawScene(renderer);
  scheduleStarfieldAnimation();
  skyElements.stage.scrollIntoView({
    behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    block: "center",
  });
}

function returnToLiveProgress() {
  const renderer = sceneRenderers.find((entry) => entry.scene === skyElements.stage);
  if (!renderer) return;
  renderer.previewStageId = null;
  renderer.focusedSpecimenKind = null;
  renderer.previewTransition = null;
  skyElements.returnLive.hidden = true;
  skyElements.inspector.hidden = true;
  selectedCelestialKind = liveProgress
    ? getStageHeroKind(liveProgress.stage.id)
    : null;
  renderUniverse();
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
  const focus = () => {
    const stage = STAGES.find((candidate) => candidate.id === item.unlockStageId);
    if (stage) previewFormation(stage, item);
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
  sceneRenderers.forEach((renderer) => setRendererHero(renderer, kind));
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
    context: canvas.getContext("2d"),
    tooltip,
    stage: STAGES[0],
    stageProgress: 0,
    totalFocusHours: 0,
    richness: 0,
    sessionStars: [],
    hoveredStarIndex: -1,
    pinnedStarIndex: -1,
    isVisible: typeof IntersectionObserver === "undefined",
    sessionSignature: "",
    parallaxX: 0,
    parallaxY: 0,
    targetParallaxX: 0,
    targetParallaxY: 0,
    unlockedCollectionKinds: new Set(),
    previewStageId: null,
    heroSpecimenKind: null,
    previewTransition: null,
    shootingStar: null,
    nextShootingStarAt: performance.now() + 5000 + Math.random() * 9000,
  };
  if (!renderer.context) throw new Error("The universe visual could not be rendered.");
  scene.dataset.renderer = "canvas";
  scene.style.touchAction = "pan-y";
  scene.addEventListener("pointerdown", (event) => handleScenePointerDown(renderer, event));
  scene.addEventListener("pointermove", (event) => handleScenePointerMove(renderer, event));
  scene.addEventListener("pointerleave", (event) => handleScenePointerLeave(renderer, event));
  scene.addEventListener("pointerup", (event) => handleScenePointerUp(renderer, event));
  scene.addEventListener("pointercancel", (event) => handleScenePointerUp(renderer, event));
  return renderer;
}

function applyStageEvolution(scene, stage, stageProgress, totalFocusHours) {
  const renderer = sceneRenderers.find((item) => item.scene === scene);
  if (!renderer) return;
  renderer.stage = stage;
  renderer.stageProgress = Math.min(1, Math.max(0, stageProgress));
  renderer.totalFocusHours = totalFocusHours;
  renderer.richness = renderer.previewStageId
    ? 1
    : Math.min(1, Math.max(0, totalFocusHours / 5));
  scene.dataset.stage = stage.id;
  scene.dataset.stageProgress = String(renderer.stageProgress);
  if (renderer.previewStageId) scene.dataset.previewStage = renderer.previewStageId;
  else delete scene.dataset.previewStage;
  scene.style.setProperty("--stage-progress", String(renderer.stageProgress));
  if (scene === skyElements.stage) {
    skyElements.stageExplorer.querySelectorAll("[data-stage-preview]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.stagePreview === renderer.previewStageId));
    });
  }
}

function updateRendererCollection(renderer, timeline, heroKind) {
  const unlocked = new Set(timeline.map((entry) => entry.stageId));
  renderer.unlockedCollectionKinds = new Set(
    COLLECTIBLES.filter((item) => unlocked.has(item.unlockStageId)).map((item) => item.kind)
  );
  renderer.heroSpecimenKind = heroKind;
}

function setRendererHero(renderer, kind) {
  if (!kind || !COLLECTIBLES.some((item) => item.kind === kind)) return;
  renderer.heroSpecimenKind = kind;
  drawScene(renderer);
}

function findCollectionBody(renderer, clientX, clientY) {
  const bounds = renderer.scene.getBoundingClientRect();
  if (bounds.width <= 0 || bounds.height <= 0) return null;
  const distance = Math.hypot(
    clientX - bounds.left - bounds.width / 2,
    clientY - bounds.top - bounds.height / 2
  );
  return distance <= Math.min(bounds.width, bounds.height) * 0.18
    ? renderer.heroSpecimenKind
    : null;
}

function formationProgress(renderer, stageId) {
  const index = STAGES.findIndex((stage) => stage.id === stageId);
  if (renderer.previewStageId) {
    const previewIndex = STAGES.findIndex((stage) => stage.id === renderer.previewStageId);
    if (index < previewIndex) return 1;
    if (index > previewIndex) return 0;
    return getPreviewTransitionProgress(renderer);
  }
  const stage = STAGES[index];
  if (!stage) return 0;
  return Math.min(1, Math.max(0,
    (renderer.totalFocusHours - stage.startHours) / (stage.targetHours - stage.startHours)
  ));
}

function getPreviewTransitionProgress(renderer) {
  if (!renderer.previewTransition) return 1;
  const linear = Math.min(
    1,
    Math.max(0, (performance.now() - renderer.previewTransition.startedAt) / renderer.previewTransition.duration)
  );
  if (linear >= 1) renderer.previewTransition = null;
  return linear * linear * (3 - 2 * linear);
}

function drawScene(renderer, timestamp = performance.now()) {
  const bounds = renderer.scene.getBoundingClientRect();
  if (bounds.width <= 0 || bounds.height <= 0) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
  const pixelWidth = Math.round(bounds.width * ratio);
  const pixelHeight = Math.round(bounds.height * ratio);
  if (renderer.canvas.width !== pixelWidth || renderer.canvas.height !== pixelHeight) {
    renderer.canvas.width = pixelWidth;
    renderer.canvas.height = pixelHeight;
  }
  const context = renderer.context;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.globalAlpha = 1;
  context.globalCompositeOperation = "source-over";
  context.fillStyle = "#02040a";
  context.fillRect(0, 0, bounds.width, bounds.height);
  advanceParallax(renderer);
  const shift = Math.min(bounds.width, bounds.height) * 0.018;
  const offsetX = renderer.parallaxX * shift;
  const offsetY = renderer.parallaxY * shift;
  drawDust(context, bounds.width, bounds.height, renderer.richness, offsetX, offsetY);
  drawFormation(context, renderer, bounds.width, bounds.height, timestamp);
  drawSessionConstellation(
    context, bounds.width, bounds.height, renderer.sessionStars, renderer.richness,
    timestamp, offsetX, offsetY, getActiveStarIndex(renderer)
  );
  drawShootingStar(context, renderer, bounds.width, bounds.height, timestamp);
}

function drawFormation(context, renderer, width, height, timestamp) {
  if (renderer.previewStageId && renderer.focusedSpecimenKind) {
    context.save();
    context.globalAlpha = getPreviewTransitionProgress(renderer);
    drawCelestialPreview(context, renderer.focusedSpecimenKind, width, height);
    context.restore();
    return;
  }
  const size = Math.min(width, height);
  const centerX = width * 0.5;
  const centerY = height * 0.5;
  const firstLight = formationProgress(renderer, "first-light");
  const starsProgress = formationProgress(renderer, "star-formation");
  const lunarProgress = formationProgress(renderer, "constellations");
  const galaxyProgress = formationProgress(renderer, "nebula");
  const blackHoleProgress = formationProgress(renderer, "black-hole");
  drawPrimordialSpark(context, centerX, centerY, size, Math.max(0.001, firstLight), timestamp);
  if (starsProgress > 0) {
    drawNebulaMist(context, centerX, centerY, size, starsProgress, timestamp, "stellar");
    drawFormationStars(context, width, height, starsProgress, timestamp);
  }
  if (lunarProgress > 0) {
    drawNebulaMist(context, centerX, centerY, size, lunarProgress * 0.28, timestamp, "lunar");
    drawLunarMoon(context, centerX, centerY, size, lunarProgress, timestamp);
  }
  if (galaxyProgress > 0) {
    drawNebulaMist(context, centerX, centerY, size, galaxyProgress, timestamp, "galactic");
    drawGalaxy(context, centerX, centerY, size, galaxyProgress, timestamp, GALAXY_STARS.length);
  }
  if (blackHoleProgress > 0) {
    drawBlackHole(context, centerX, centerY, size, blackHoleProgress, timestamp);
  }
}

function drawPrimordialSpark(context, x, y, size, progress, timestamp) {
  if (progress < 0) return;
  const pulse = 0.88 + Math.sin(timestamp / 1100) * 0.12;
  const radius = size * (0.008 + progress * 0.34);
  const glow = context.createRadialGradient(x, y, 0, x, y, Math.max(3, radius));
  glow.addColorStop(0, `rgba(255, 251, 227, ${0.32 + progress * 0.22})`);
  glow.addColorStop(0.12, `rgba(255, 221, 161, ${0.2 + progress * 0.12})`);
  glow.addColorStop(0.48, `rgba(187, 143, 210, ${progress * 0.08})`);
  glow.addColorStop(1, "rgba(0,0,0,0)");
  context.save();
  context.globalCompositeOperation = "screen";
  context.fillStyle = glow;
  context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  const pointAlpha = (0.34 + progress * 0.18) * pulse;
  const point = context.createRadialGradient(x, y, 0, x, y, Math.max(1.4, size * 0.012));
  point.addColorStop(0, `rgba(255,255,242,${pointAlpha})`);
  point.addColorStop(0.25, `rgba(255,233,185,${pointAlpha * 0.66})`);
  point.addColorStop(1, "rgba(0,0,0,0)");
  context.fillStyle = point;
  context.fillRect(x - size * 0.014, y - size * 0.014, size * 0.028, size * 0.028);
  context.restore();
}

function drawNebulaMist(context, x, y, size, progress, timestamp, variant) {
  const palettes = {
    stellar: [[94, 102, 205], [146, 83, 174], [54, 113, 178]],
    lunar: [[91, 120, 169], [88, 83, 151], [168, 139, 178]],
    galactic: [[46, 94, 192], [126, 71, 169], [211, 157, 88]],
  };
  const colors = palettes[variant];
  const drift = Math.sin(timestamp / 18000) * size * 0.025;
  const orbit = timestamp / 32000;
  const layers = [
    [x - size * 0.19 + drift + Math.cos(orbit) * size * 0.025, y - size * 0.12 + Math.sin(orbit) * size * 0.025, size * 0.62, colors[0]],
    [x + size * 0.2 - drift + Math.cos(orbit + 2) * size * 0.022, y + size * 0.1 + Math.sin(orbit + 2) * size * 0.022, size * 0.54, colors[1]],
    [x + size * 0.03 + Math.cos(orbit + 4) * size * 0.018, y - size * 0.23 + Math.sin(orbit + 4) * size * 0.018, size * 0.42, colors[2]],
  ];
  context.save();
  context.globalCompositeOperation = "screen";
  layers.forEach(([cx, cy, radius, color], index) => {
    const alpha = progress * (variant === "galactic" ? 0.19 : 0.145) * (index === 1 ? 0.8 : 1);
    const gradient = context.createRadialGradient(cx, cy, 0, cx, cy, radius);
    gradient.addColorStop(0, `rgba(${color.join(",")},${alpha})`);
    gradient.addColorStop(0.42, `rgba(${color.join(",")},${alpha * 0.48})`);
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    context.fillStyle = gradient;
    context.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
  });
  context.restore();
}

function drawFormationStars(context, width, height, progress, timestamp) {
  const count = Math.floor(FORMATION_STARS.length * progress);
  context.save();
  context.globalCompositeOperation = "screen";
  for (let index = 0; index < count; index += 1) {
    const star = FORMATION_STARS[index];
    const x = star.x * width;
    const y = star.y * height;
    const twinkle = 0.72 + (Math.sin(timestamp / 900 + star.phase) + 1) * 0.14;
    const alpha = progress * twinkle;
    const radius = star.size * (0.6 + progress * 0.4);
    context.globalAlpha = alpha;
    context.fillStyle = star.color.hex;
    context.fillRect(x, y, radius, radius);
    if (index % 11 === 0) drawCrossFlare(context, x, y, 3.2 + radius * 2, star.color.hex, alpha * 0.68);
  }
  context.restore();
}

function drawCrossFlare(context, x, y, length, color, alpha = 1) {
  const rgb = SUBJECT_COLORS[Object.keys(SUBJECT_COLORS).find((key) => SUBJECT_COLORS[key].hex === color)]?.rgb || "210,230,255";
  context.save();
  context.globalAlpha = alpha;
  context.lineWidth = 0.65;
  const vertical = context.createLinearGradient(x, y - length, x, y + length);
  vertical.addColorStop(0, "rgba(0,0,0,0)");
  vertical.addColorStop(0.5, `rgba(${rgb},0.72)`);
  vertical.addColorStop(1, "rgba(0,0,0,0)");
  context.strokeStyle = vertical;
  context.beginPath();
  context.moveTo(x, y - length);
  context.lineTo(x, y + length);
  context.stroke();
  const horizontal = context.createLinearGradient(x - length * 0.62, y, x + length * 0.62, y);
  horizontal.addColorStop(0, "rgba(0,0,0,0)");
  horizontal.addColorStop(0.5, `rgba(${rgb},0.54)`);
  horizontal.addColorStop(1, "rgba(0,0,0,0)");
  context.strokeStyle = horizontal;
  context.beginPath();
  context.moveTo(x - length * 0.62, y);
  context.lineTo(x + length * 0.62, y);
  context.stroke();
  context.restore();
}

let moonSurface = null;

function getMoonSurface() {
  if (!moonSurface) {
    moonSurface = document.createElement("canvas");
    moonSurface.width = 128;
    moonSurface.height = 128;
  }
  return moonSurface;
}

function drawLunarMoon(context, x, y, size, progress, timestamp) {
  const radius = size * (0.035 + progress * 0.105);
  const moonCanvas = getMoonSurface();
  const moonContext = moonCanvas.getContext("2d");
  if (!moonContext) return;
  const pixelSize = moonCanvas.width;
  const center = pixelSize / 2;
  const moonRadius = 43;
  moonContext.clearRect(0, 0, pixelSize, pixelSize);
  moonContext.globalCompositeOperation = "source-over";
  const gradient = moonContext.createRadialGradient(center - moonRadius * 0.32, center - moonRadius * 0.35, moonRadius * 0.04, center, center, moonRadius);
  gradient.addColorStop(0, "rgba(255,255,248,0.98)");
  gradient.addColorStop(0.65, "rgba(220,230,237,0.96)");
  gradient.addColorStop(1, "rgba(131,151,171,0.94)");
  moonContext.fillStyle = gradient;
  moonContext.beginPath();
  moonContext.arc(center, center, moonRadius, 0, Math.PI * 2);
  moonContext.fill();
  [[48, 43, 4], [73, 57, 5], [54, 77, 3], [79, 36, 2.5]].forEach(([cx, cy, craterRadius]) => {
    moonContext.fillStyle = "rgba(73,87,101,0.17)";
    moonContext.beginPath();
    moonContext.arc(cx, cy, craterRadius, 0, Math.PI * 2);
    moonContext.fill();
    moonContext.strokeStyle = "rgba(255,255,255,0.2)";
    moonContext.lineWidth = 0.8;
    moonContext.beginPath();
    moonContext.arc(cx - 0.5, cy - 0.5, craterRadius, Math.PI * 1.05, Math.PI * 1.8);
    moonContext.stroke();
  });
  moonContext.globalCompositeOperation = "destination-out";
  const illuminated = 0.08 + progress * 0.88;
  const shadowOffset = moonRadius * (0.18 + illuminated * 2.05);
  moonContext.beginPath();
  moonContext.arc(center - shadowOffset, center, moonRadius * 1.02, 0, Math.PI * 2);
  moonContext.fill();
  context.save();
  context.globalAlpha = progress;
  context.globalCompositeOperation = "screen";
  context.shadowColor = "rgba(213,231,247,0.54)";
  context.shadowBlur = radius * 0.34;
  context.drawImage(moonCanvas, x - radius * 1.25, y - radius * 1.25, radius * 2.5, radius * 2.5);
  context.shadowBlur = 0;
  context.globalAlpha = progress * 0.25;
  context.strokeStyle = "rgba(183,211,239,0.75)";
  context.lineWidth = 0.65;
  context.beginPath();
  context.ellipse(x, y, size * 0.33, size * 0.15, -0.24, 0, Math.PI * 2);
  context.stroke();
  context.globalAlpha = progress * 0.11;
  context.beginPath();
  context.ellipse(x, y, size * 0.41, size * 0.19, 0.32, 0, Math.PI * 2);
  context.stroke();
  context.restore();
}

function drawGalaxy(context, x, y, size, progress, timestamp, starCount) {
  const count = Math.min(starCount, Math.floor(2600 * progress));
  const scale = size * (0.11 + progress * 0.25);
  const rotation = timestamp * 0.000012;
  context.save();
  context.translate(x, y);
  context.rotate(-0.28);
  context.scale(1, 0.58);
  context.rotate(rotation);
  context.globalCompositeOperation = "screen";
  for (let index = 0; index < count; index += 1) {
    const star = GALAXY_STARS[index];
    const angle = star.angle + star.radius * 2.6;
    const radius = star.radius * scale;
    const px = Math.cos(angle) * radius;
    const py = Math.sin(angle) * radius;
    const coreFade = Math.max(0.16, 1 - star.radius * 0.8);
    context.globalAlpha = progress * star.alpha * coreFade;
    context.fillStyle = star.color;
    context.fillRect(px, py, star.size, star.size);
  }
  const coreRadius = size * (0.012 + progress * 0.024);
  const core = context.createRadialGradient(0, 0, 0, 0, 0, coreRadius * 3.2);
  core.addColorStop(0, `rgba(255,244,208,${0.7 * progress})`);
  core.addColorStop(0.25, `rgba(250,209,155,${0.25 * progress})`);
  core.addColorStop(1, "rgba(0,0,0,0)");
  context.fillStyle = core;
  context.fillRect(-coreRadius * 3.2, -coreRadius * 3.2, coreRadius * 6.4, coreRadius * 6.4);
  context.restore();
}

function drawBlackHole(context, x, y, size, progress, timestamp) {
  const radius = size * (0.085 + progress * 0.12);
  context.save();
  context.translate(x, y);
  context.globalCompositeOperation = "screen";
  context.globalAlpha = progress;
  context.rotate(-0.12 + Math.sin(timestamp / 8000) * 0.025);
  const disk = context.createLinearGradient(-radius * 1.75, 0, radius * 1.75, 0);
  disk.addColorStop(0, "rgba(255,151,61,0)");
  disk.addColorStop(0.26, "rgba(255,174,76,0.72)");
  disk.addColorStop(0.47, "rgba(255,239,190,0.98)");
  disk.addColorStop(0.66, "rgba(255,181,81,0.82)");
  disk.addColorStop(1, "rgba(255,151,61,0)");
  context.shadowColor = "rgba(255,168,72,0.72)";
  context.shadowBlur = radius * 0.32;
  context.strokeStyle = disk;
  context.lineWidth = Math.max(1, size * 0.0035);
  context.beginPath();
  context.ellipse(0, 0, radius * 1.72, radius * 0.25, 0, 0, Math.PI * 2);
  context.stroke();
  context.shadowBlur = 0;
  context.globalAlpha = progress * 0.66;
  context.strokeStyle = "rgba(255,217,156,0.72)";
  context.lineWidth = Math.max(0.5, size * 0.0015);
  context.beginPath();
  context.ellipse(0, 0, radius * 1.18, radius * 0.13, 0, 0, Math.PI * 2);
  context.stroke();
  context.globalAlpha = progress * 0.48;
  context.strokeStyle = "rgba(255,202,126,0.52)";
  context.lineWidth = Math.max(0.6, size * 0.002);
  context.beginPath();
  context.moveTo(-radius * 0.9, -radius * 0.04);
  context.quadraticCurveTo(-radius * 0.4, -radius * 0.96, 0, -radius * 0.42);
  context.quadraticCurveTo(radius * 0.4, -radius * 0.96, radius * 0.9, -radius * 0.04);
  context.stroke();
  context.beginPath();
  context.moveTo(-radius * 0.9, radius * 0.04);
  context.quadraticCurveTo(-radius * 0.4, radius * 0.68, 0, radius * 0.34);
  context.quadraticCurveTo(radius * 0.4, radius * 0.68, radius * 0.9, radius * 0.04);
  context.stroke();
  context.globalCompositeOperation = "source-over";
  context.globalAlpha = 1;
  context.fillStyle = "#000000";
  context.beginPath();
  context.arc(0, 0, radius * 0.39, 0, Math.PI * 2);
  context.fill();
  context.restore();
}

function drawShootingStar(context, renderer, width, height, timestamp) {
  if (renderer.richness < 0.2) return;
  if (!renderer.shootingStar && timestamp >= renderer.nextShootingStarAt) {
    renderer.shootingStar = {
      start: timestamp,
      duration: 700 + Math.random() * 450,
      x: Math.random() * width * 0.75,
      y: Math.random() * height * 0.48,
      dx: width * (0.12 + Math.random() * 0.1),
      dy: height * (0.06 + Math.random() * 0.08),
    };
    renderer.nextShootingStarAt = timestamp + 9000 + Math.random() * 14000;
  }
  const shooting = renderer.shootingStar;
  if (!shooting) return;
  const progress = (timestamp - shooting.start) / shooting.duration;
  if (progress >= 1) {
    renderer.shootingStar = null;
    return;
  }
  const x = shooting.x + shooting.dx * progress;
  const y = shooting.y + shooting.dy * progress;
  context.save();
  context.globalAlpha = Math.sin(progress * Math.PI) * 0.7;
  const trail = context.createLinearGradient(x - shooting.dx * 0.12, y - shooting.dy * 0.12, x, y);
  trail.addColorStop(0, "rgba(190,221,255,0)");
  trail.addColorStop(1, "rgba(231,244,255,0.86)");
  context.strokeStyle = trail;
  context.lineWidth = 0.8;
  context.beginPath();
  context.moveTo(x - shooting.dx * 0.12, y - shooting.dy * 0.12);
  context.lineTo(x, y);
  context.stroke();
  context.restore();
}

function drawDust(context, width, height, richness, offsetX, offsetY, limit = DUST_STARS.length) {
  if (richness <= 0) return;
  const alphaScale = richness;
  for (let index = 0; index < Math.min(limit, DUST_STARS.length); index += 1) {
    const star = DUST_STARS[index];
    const twinkle = 0.86 + Math.sin(performance.now() * 0.001 + star.phase) * 0.14;
    context.globalAlpha = star.alpha * alphaScale * twinkle;
    context.fillStyle = star.tint;
    context.fillRect(star.x * width + offsetX, star.y * height + offsetY, star.size, star.size);
  }
  context.globalAlpha = 1;
}

function drawSessionConstellation(context, width, height, stars, richness, timestamp, offsetX, offsetY, activeStarIndex) {
  stars.slice(-4).forEach((star) => {
    context.save();
    context.globalAlpha = 0.24;
    context.strokeStyle = star.color.hex;
    context.lineWidth = 0.6;
    context.beginPath();
    context.moveTo(star.x * width + offsetX, star.y * height + offsetY);
    context.lineTo(star.x * width + offsetX + 8, star.y * height + offsetY - 4);
    context.stroke();
    context.restore();
  });
  stars.forEach((star, index) => {
    const x = star.x * width + offsetX;
    const y = star.y * height + offsetY;
    const twinkle = 0.92 + ((Math.sin(timestamp / 2100 + star.phase) + 1) / 2) * 0.08;
    context.save();
    context.globalAlpha = (index === activeStarIndex ? 0.8 : 0.3 + richness * 0.15) * twinkle;
    context.fillStyle = star.color.hex;
    context.fillRect(x, y, Math.min(1.8, star.size), Math.min(1.8, star.size));
    context.restore();
  });
}

function drawCelestialPreview(context, kind, width, height) {
  context.fillStyle = "#02040a";
  context.fillRect(0, 0, width, height);
  drawDust(context, width, height, 0.72, 0, 0, 72);
  const x = width / 2;
  const y = height / 2;
  const size = Math.min(width, height);
  const now = performance.now();
  if (kind === "moon") drawLunarMoon(context, x, y, size, 0.8, now);
  else if (kind === "galaxy") drawGalaxy(context, x, y, size, 1, now, 520);
  else if (kind === "black-hole") drawBlackHole(context, x, y, size, 1, now);
  else if (kind === "nebula" || kind === "planetary-nebula") {
    drawNebulaMist(context, x, y, size, 0.9, now, "galactic");
    drawFormationStars(context, width, height, 0.55, now);
  } else if (kind === "binary") {
    drawSmallStar(context, x - size * 0.12, y, "#dceeff", size * 0.12);
    drawSmallStar(context, x + size * 0.12, y, "#a9d5ff", size * 0.085);
    context.strokeStyle = "rgba(167,198,231,0.3)";
    context.lineWidth = 0.55;
    context.beginPath();
    context.ellipse(x, y, size * 0.28, size * 0.1, -0.2, 0, Math.PI * 2);
    context.stroke();
  } else if (kind === "constellation") {
    for (let index = 0; index < 8; index += 1) {
      const star = FORMATION_STARS[index * 7];
      drawSmallStar(context, star.x * width, star.y * height, star.color.hex, 1.4);
    }
  } else if (kind === "ringed-planet") {
    drawNebulaMist(context, x, y, size * 0.8, 0.36, now, "lunar");
    context.save();
    context.globalAlpha = 0.62;
    context.strokeStyle = "rgba(198,213,235,0.82)";
    context.lineWidth = 1;
    context.beginPath();
    context.ellipse(x, y, size * 0.27, size * 0.1, -0.25, 0, Math.PI * 2);
    context.stroke();
    context.restore();
    drawSmallStar(context, x, y, "#9dcaff", size * 0.07);
  } else {
    drawPrimordialSpark(context, x, y, size, 0.86, now);
    if (kind === "planet") drawNebulaMist(context, x, y, size * 0.72, 0.48, now, "stellar");
  }
}

function drawSmallStar(context, x, y, color, radius) {
  const glow = context.createRadialGradient(x, y, 0, x, y, radius * 4);
  glow.addColorStop(0, color);
  glow.addColorStop(0.24, color);
  glow.addColorStop(1, "rgba(0,0,0,0)");
  context.save();
  context.globalCompositeOperation = "screen";
  context.fillStyle = glow;
  context.fillRect(x - radius * 4, y - radius * 4, radius * 8, radius * 8);
  context.fillStyle = color;
  context.fillRect(x - radius * 0.35, y - radius * 0.35, radius * 0.7, radius * 0.7);
  context.restore();
}

function advanceParallax(renderer) {
  renderer.parallaxX += (renderer.targetParallaxX - renderer.parallaxX) * 0.14;
  renderer.parallaxY += (renderer.targetParallaxY - renderer.parallaxY) * 0.14;
  if (Math.abs(renderer.targetParallaxX - renderer.parallaxX) < 0.001) renderer.parallaxX = renderer.targetParallaxX;
  if (Math.abs(renderer.targetParallaxY - renderer.parallaxY) < 0.001) renderer.parallaxY = renderer.targetParallaxY;
}

function handleScenePointerMove(renderer, event) {
  if (renderer.drag && renderer.drag.pointerId === event.pointerId) {
    const dx = event.clientX - renderer.drag.startX;
    const dy = event.clientY - renderer.drag.startY;
    if (Math.hypot(dx, dy) > 5) renderer.drag.moved = true;
    setPointerParallax(renderer, event.clientX, event.clientY);
    scheduleStarfieldAnimation();
    return;
  }
  if (event.pointerType !== "touch") {
    renderer.hoveredStarIndex = findSessionStarAt(renderer, event.clientX, event.clientY);
    if (renderer.hoveredStarIndex >= 0) {
      const bounds = renderer.scene.getBoundingClientRect();
      showSessionTooltip(renderer, renderer.hoveredStarIndex, event.clientX - bounds.left, event.clientY - bounds.top);
    } else hideSessionTooltip(renderer);
  }
  setPointerParallax(renderer, event.clientX, event.clientY);
  scheduleStarfieldAnimation();
}

function handleScenePointerLeave(renderer, event) {
  if (event.pointerType === "touch" || renderer.drag) return;
  renderer.targetParallaxX = 0;
  renderer.targetParallaxY = 0;
  renderer.hoveredStarIndex = -1;
  if (renderer.pinnedStarIndex < 0) hideSessionTooltip(renderer);
  scheduleStarfieldAnimation();
}

function handleScenePointerDown(renderer, event) {
  if (event.target.closest("[data-sky-ui], [data-sky-inspector], [data-sky-quick-jumps], [data-stage-explorer]")) return;
  renderer.drag = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false };
}

function handleScenePointerUp(renderer, event) {
  if (!renderer.drag || renderer.drag.pointerId !== event.pointerId) return;
  const { moved } = renderer.drag;
  renderer.drag = null;
  if (!moved) {
    const specimenKind = findCollectionBody(renderer, event.clientX, event.clientY);
    const item = COLLECTIBLES.find((specimen) => specimen.kind === specimenKind);
    if (item && renderer.unlockedCollectionKinds.has(item.kind)) {
      focusCelestialInStage(item);
      return;
    }
    renderer.pinnedStarIndex = findSessionStarAt(renderer, event.clientX, event.clientY);
    if (renderer.pinnedStarIndex >= 0) {
      const position = getSessionStarScreenPosition(renderer, renderer.pinnedStarIndex);
      showSessionTooltip(renderer, renderer.pinnedStarIndex, position.x, position.y);
    }
  }
  scheduleStarfieldAnimation();
}

function setPointerParallax(renderer, clientX, clientY) {
  const bounds = renderer.scene.getBoundingClientRect();
  if (bounds.width <= 0 || bounds.height <= 0) return;
  renderer.targetParallaxX = Math.max(-1, Math.min(1, ((clientX - bounds.left) / bounds.width - 0.5) * 2));
  renderer.targetParallaxY = Math.max(-1, Math.min(1, ((clientY - bounds.top) / bounds.height - 0.5) * 2));
}

function findSessionStarAt(renderer, clientX, clientY) {
  const bounds = renderer.scene.getBoundingClientRect();
  const x = clientX - bounds.left;
  const y = clientY - bounds.top;
  const shift = Math.min(bounds.width, bounds.height) * 0.018;
  let closestIndex = -1;
  let closestDistance = Infinity;
  renderer.sessionStars.forEach((star, index) => {
    const sx = star.x * bounds.width + renderer.parallaxX * shift;
    const sy = star.y * bounds.height + renderer.parallaxY * shift;
    const distance = Math.hypot(x - sx, y - sy);
    if (distance <= Math.max(12, star.size * 2 + 8) && distance < closestDistance) {
      closestIndex = index;
      closestDistance = distance;
    }
  });
  return closestIndex;
}

function getSessionStarScreenPosition(renderer, index) {
  const star = renderer.sessionStars[index];
  const bounds = renderer.scene.getBoundingClientRect();
  const shift = Math.min(bounds.width, bounds.height) * 0.018;
  return {
    x: (star?.x || 0) * bounds.width + renderer.parallaxX * shift,
    y: (star?.y || 0) * bounds.height + renderer.parallaxY * shift,
  };
}

function showSessionTooltip(renderer, index, x, y) {
  const star = renderer.sessionStars[index];
  if (!star) return;
  const bounds = renderer.scene.getBoundingClientRect();
  const tooltipText = `${star.subject} ? ${formatStarDuration(star.durationMs)} ? ${STAR_DATE_FORMATTER.format(new Date(star.startedAt))}`;
  if (renderer.tooltip.textContent !== tooltipText) renderer.tooltip.textContent = tooltipText;
  renderer.tooltip.hidden = false;
  const left = Math.max(8, Math.min(x + 12, bounds.width - renderer.tooltip.offsetWidth - 8));
  const preferredTop = y - renderer.tooltip.offsetHeight - 12;
  const top = preferredTop >= 8 ? preferredTop : Math.min(bounds.height - renderer.tooltip.offsetHeight - 8, y + 18);
  renderer.tooltip.style.left = `${left}px`;
  renderer.tooltip.style.top = `${Math.max(8, top)}px`;
}

function hideSessionTooltip(renderer) {
  renderer.tooltip.hidden = true;
}

function getActiveStarIndex(renderer) {
  return renderer.pinnedStarIndex >= 0 ? renderer.pinnedStarIndex : renderer.hoveredStarIndex;
}

function formatStarDuration(durationMs) {
  const totalMinutes = Math.floor(Math.max(0, durationMs) / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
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

function needsSceneAnimation() {
  return true;
}

function handleSessionCompleted(event) {
  const sessionId = event.detail?.sessionId;
  if (!sessionId) return;
  if (sceneRenderers.some((renderer) => renderer.sessionStars.some((star) => star.id === String(sessionId)))) {
    scheduleStarfieldAnimation();
  }
}

function hashSessionId(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) hash = Math.imul(hash ^ value.charCodeAt(index), 16777619);
  return hash >>> 0;
}

function scheduleStarfieldAnimation() {
  if (
    animationFrameId !== null ||
    document.visibilityState === "hidden" ||
    document.querySelector("#universe-view")?.hidden ||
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
  if (document.visibilityState === "hidden" || document.querySelector("#universe-view")?.hidden) return;

  if (timestamp - lastAnimationFrameAt >= 1000 / 30) {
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
  scheduleStarfieldAnimation();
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
  if (
    document.visibilityState === "hidden" ||
    document.querySelector("#universe-view")?.hidden
  ) return false;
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

function createDustStars() {
  let seed = 48271;
  const next = () => {
    seed = (Math.imul(seed, 16807) >>> 0) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  return Array.from({ length: 1800 }, () => ({
    x: next(), y: next(), alpha: 0.32 + next() * 0.58,
    tint: next() > 0.78 ? "#c8dcff" : "#eef5ff",
    size: 0.6 + next() * 1.2, phase: next() * Math.PI * 2,
  }));
}

function createFormationStars() {
  let seed = 193721;
  const next = () => {
    seed = (Math.imul(seed, 48271) >>> 0) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const colors = Object.values(SUBJECT_COLORS);
  return Array.from({ length: 180 }, (_, index) => ({
    x: 0.035 + next() * 0.93,
    y: 0.045 + next() * 0.91,
    size: 0.6 + next() * 1.2,
    phase: next() * Math.PI * 2,
    color: index % 5 === 0 ? colors[index % colors.length] : { hex: "#e4f3ff", rgb: "228,243,255" },
  }));
}

function createGalaxyStars() {
  let seed = 91741;
  const next = () => {
    seed = (Math.imul(seed, 48271) >>> 0) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const colors = ["#8abaff", "#b59be8", "#f4d9a0", "#dceaff"];
  return Array.from({ length: 2600 }, () => {
    const radius = Math.pow(next(), 0.82);
    const arm = Math.floor(next() * 3);
    const angle = arm * (Math.PI * 2 / 3) + radius * 8 + (next() - 0.5) * 0.5;
    return {
      radius,
      angle,
      alpha: 0.28 + next() * 0.7,
      size: 0.6 + next() * 0.8,
      color: colors[Math.floor(next() * colors.length)],
    };
  });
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

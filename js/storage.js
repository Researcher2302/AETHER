"use strict";

const SUPABASE_URL = "https://osuakobnvairepgxkomi.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_cjwRcuGKzGAQHXqI4nYN2w_xXoTYIu-";

export const supabaseClient = window.supabase
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

const TIMER_STORAGE_KEY = "aether.timer.v1";
const DEFAULT_SETTINGS = {
  dailyFocusTargetHours: 10,
  deepFocusEnabled: false,
};

export function loadTimerData() {
  const serialized = window.localStorage.getItem(TIMER_STORAGE_KEY);
  if (serialized === null) {
    return {
      activeSession: null,
      completedSessions: [],
      settings: { ...DEFAULT_SETTINGS },
      milestones: [],
      universeTimeline: [],
    };
  }

  let data;
  try {
    data = JSON.parse(serialized);
  } catch (error) {
    throw new Error("Saved timer data is unreadable. It has been preserved.", { cause: error });
  }

  if (
    !data ||
    typeof data !== "object" ||
    !Array.isArray(data.completedSessions) ||
    (data.activeSession !== null && !isValidActiveSession(data.activeSession)) ||
    !data.completedSessions.every(isValidCompletedSession)
  ) {
    throw new Error("Saved timer data is invalid. It has been preserved.");
  }

  const normalizedData = {
    ...data,
    activeSession: data.activeSession
      ? {
          ...data.activeSession,
          interruptions: Array.isArray(data.activeSession.interruptions)
            ? data.activeSession.interruptions
            : data.activeSession.interruptions === undefined
              ? []
              : data.activeSession.interruptions,
        }
      : null,
    completedSessions: data.completedSessions.map((session) => ({
      ...session,
      interruptions: Array.isArray(session.interruptions)
        ? session.interruptions
        : session.interruptions === undefined
          ? []
          : session.interruptions,
    })),
    settings: !Object.prototype.hasOwnProperty.call(data, "settings")
      ? { ...DEFAULT_SETTINGS }
      : data.settings &&
          typeof data.settings === "object" &&
          !Array.isArray(data.settings)
        ? { ...DEFAULT_SETTINGS, ...data.settings }
        : data.settings,
    milestones: Object.prototype.hasOwnProperty.call(data, "milestones")
      ? data.milestones
      : [],
    universeTimeline: Object.prototype.hasOwnProperty.call(data, "universeTimeline")
      ? data.universeTimeline
      : [],
  };

  if (
    !isValidSettings(normalizedData.settings) ||
    !Array.isArray(normalizedData.milestones) ||
    !normalizedData.milestones.every(isValidMilestone) ||
    !Array.isArray(normalizedData.universeTimeline) ||
    !normalizedData.universeTimeline.every(isValidUniverseTimelineEntry)
  ) {
    throw new Error("Saved timer data is invalid. It has been preserved.");
  }

  return normalizedData;
}

export function saveTimerData(data) {
  window.localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(data));
  window.dispatchEvent(new Event("aether:timer-data-changed"));
  pushStateToCloud(data).catch((error) => {
    console.error("Cloud sync error:", error instanceof Error ? error.message : error);
  });
}

export function applyRealtimeState(data) {
  const serialized = JSON.stringify(data);
  if (serialized === window.localStorage.getItem(TIMER_STORAGE_KEY)) return;

  window.localStorage.setItem(TIMER_STORAGE_KEY, serialized);
  window.dispatchEvent(new Event("aether:timer-data-changed"));
}

async function pushStateToCloud(data) {
  if (!supabaseClient) return;
  const { data: { session }, error: sessionError } = await supabaseClient.auth.getSession();
  if (sessionError) throw sessionError;
  if (!session?.user) return;

  const { error } = await supabaseClient.from("aether_state").upsert({
    user_id: session.user.id,
    data,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
}

export async function pullStateFromCloud() {
  if (!supabaseClient) throw new Error("Supabase is not configured.");
  const { data: { session }, error: sessionError } = await supabaseClient.auth.getSession();
  if (sessionError) throw sessionError;
  if (!session?.user) return false;

  const { data: row, error } = await supabaseClient
    .from("aether_state")
    .select("data")
    .eq("user_id", session.user.id)
    .maybeSingle();

  if (error) throw error;

  if (row?.data) {
    window.localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(row.data));
    window.dispatchEvent(new Event("aether:timer-data-changed"));
  } else {
    // First time signing in: upload existing local data to the cloud
    await pushStateToCloud(loadTimerData());
  }
  return true;
}

export function isValidActiveSession(session) {
  const validBase = Boolean(
    session &&
      typeof session.id === "string" &&
      typeof session.subject === "string" &&
      ["Physics", "Chemistry", "Biology", "Mathematics"].includes(session.subject) &&
      Number.isFinite(session.startedAt) &&
      ["running", "paused", "review"].includes(session.status) &&
      Array.isArray(session.pauses) &&
      (session.pausedAt === null || Number.isFinite(session.pausedAt)) &&
      (session.reviewEndedAt === null || Number.isFinite(session.reviewEndedAt)) &&
      session.pauses.every(
        (pause) =>
          pause &&
          Number.isFinite(pause.startedAt) &&
          (pause.endedAt === null ||
            (Number.isFinite(pause.endedAt) && pause.endedAt >= pause.startedAt))
      ) &&
      (session.interruptions === undefined ||
        isValidInterruptionList(session.interruptions, true))
  );

  if (!validBase) return false;
  if (session.status === "running") {
    return session.pausedAt === null && session.reviewEndedAt === null &&
      session.pauses.every((pause) => pause.endedAt !== null);
  }
  if (session.status === "paused") {
    const lastPause = session.pauses[session.pauses.length - 1];
    return Number.isFinite(session.pausedAt) &&
      session.reviewEndedAt === null &&
      Boolean(lastPause) &&
      lastPause.endedAt === null &&
      lastPause.startedAt === session.pausedAt;
  }
  return Number.isFinite(session.reviewEndedAt) &&
    session.reviewEndedAt >= session.startedAt &&
    [null, "long-running"].includes(session.reviewReason);
}

function isValidCompletedSession(session) {
  return Boolean(
    session &&
      typeof session.id === "string" &&
      ["Physics", "Chemistry", "Biology", "Mathematics"].includes(session.subject) &&
      Number.isFinite(session.startedAt) &&
      Number.isFinite(session.endedAt) &&
      Number.isFinite(session.durationMs) &&
      session.durationMs >= 0 &&
      Array.isArray(session.pauses) &&
      (session.interruptions === undefined ||
        isValidInterruptionList(session.interruptions, false))
  );
}

function isValidSettings(settings) {
  return Boolean(
    settings &&
      typeof settings === "object" &&
      Number.isFinite(settings.dailyFocusTargetHours) &&
      settings.dailyFocusTargetHours > 0 &&
      settings.dailyFocusTargetHours <= 24 &&
      typeof settings.deepFocusEnabled === "boolean"
  );
}

function isValidInterruptionList(interruptions, allowOpen) {
  return Array.isArray(interruptions) &&
    interruptions.every(
      (interruption) =>
        interruption &&
        Number.isFinite(interruption.startedAt) &&
        (interruption.endedAt === null
          ? allowOpen
          : Number.isFinite(interruption.endedAt) &&
            interruption.endedAt >= interruption.startedAt)
    );
}

function isValidMilestone(milestone) {
  return Boolean(
    milestone &&
      typeof milestone.id === "string" &&
      typeof milestone.name === "string" &&
      milestone.name.trim().length > 0 &&
      milestone.name.length <= 60 &&
      isValidDateOnly(milestone.targetDate)
  );
}

function isValidUniverseTimelineEntry(entry) {
  return Boolean(
    entry &&
      typeof entry.stageId === "string" &&
      entry.stageId.length > 0 &&
      entry.stageId.length <= 60 &&
      typeof entry.stageName === "string" &&
      entry.stageName.trim().length > 0 &&
      entry.stageName.length <= 60 &&
      Number.isFinite(entry.reachedAt) &&
      Number.isFinite(new Date(entry.reachedAt).getTime()) &&
      Number.isFinite(entry.focusHours) &&
      entry.focusHours >= 0
  );
}

function isValidDateOnly(dateString) {
  if (typeof dateString !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateString)) {
    return false;
  }

  const parsedDate = new Date(`${dateString}T00:00:00.000Z`);
  return Number.isFinite(parsedDate.getTime()) &&
    parsedDate.toISOString().slice(0, 10) === dateString;
}
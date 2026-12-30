"use strict";

export function getFocusForRange(sessions, rangeStart, rangeEnd, now) {
  if (
    !Array.isArray(sessions) ||
    !Number.isFinite(rangeStart) ||
    !Number.isFinite(rangeEnd) ||
    rangeEnd <= rangeStart
  ) {
    return 0;
  }

  return sessions.reduce(
    (total, session) =>
      total + getSessionFocusInRange(session, rangeStart, rangeEnd, now),
    0
  );
}

export function getSessionFocusInRange(session, rangeStart, rangeEnd, now) {
  return getSessionIntervals(session, now).reduce((total, interval) => {
    const overlapStart = Math.max(rangeStart, interval.start);
    const overlapEnd = Math.min(rangeEnd, interval.end);
    return total + Math.max(0, overlapEnd - overlapStart);
  }, 0);
}

export function getSessionIntervals(session, now) {
  const sessionEnd = Number.isFinite(session.reviewEndedAt)
    ? session.reviewEndedAt
    : Number.isFinite(session.endedAt)
      ? session.endedAt
      : now;
  if (
    !Number.isFinite(session.startedAt) ||
    !Number.isFinite(sessionEnd) ||
    sessionEnd <= session.startedAt
  ) {
    return [];
  }

  const intervals = [];
  let cursor = session.startedAt;
  const pauses = Array.isArray(session.pauses)
    ? [...session.pauses].sort((first, second) => first.startedAt - second.startedAt)
    : [];

  for (const pause of pauses) {
    if (!Number.isFinite(pause.startedAt) || pause.startedAt >= sessionEnd) break;

    const pauseStart = Math.max(cursor, pause.startedAt);
    if (pauseStart > cursor) intervals.push({ start: cursor, end: pauseStart });

    const pauseEnd = Number.isFinite(pause.endedAt)
      ? Math.min(sessionEnd, pause.endedAt)
      : sessionEnd;
    cursor = Math.max(cursor, pauseEnd);
    if (!Number.isFinite(pause.endedAt)) break;
  }

  if (cursor < sessionEnd) intervals.push({ start: cursor, end: sessionEnd });
  return intervals;
}

export function getSessionFocusMs(session, now) {
  return getSessionIntervals(session, now).reduce(
    (total, interval) => total + interval.end - interval.start,
    0
  );
}

export function getCompletedFocusMs(sessions) {
  return sessions.reduce((total, session) => {
    return Number.isFinite(session.durationMs) && session.durationMs > 0
      ? total + session.durationMs
      : total;
  }, 0);
}

export function getStreakStats(sessions, now) {
  const focusedDays = [];
  for (const session of sessions) {
    for (const interval of getSessionIntervals(session, now)) {
      const end = Math.min(interval.end, now);
      if (end <= interval.start) continue;

      const firstDay = getLocalDayNumber(interval.start);
      const lastDay = getLocalDayNumber(end - 1);
      if (firstDay !== null && lastDay !== null) {
        focusedDays.push({ start: firstDay, end: lastDay });
      }
    }
  }

  focusedDays.sort((first, second) => first.start - second.start);
  const streakRanges = [];
  focusedDays.forEach((range) => {
    const previous = streakRanges[streakRanges.length - 1];
    if (previous && range.start <= previous.end + 1) {
      previous.end = Math.max(previous.end, range.end);
    } else {
      streakRanges.push({ ...range });
    }
  });

  const bestDays = streakRanges.reduce(
    (longest, range) => Math.max(longest, range.end - range.start + 1),
    0
  );
  const today = getLocalDayNumber(now);
  const currentRange =
    streakRanges.find((range) => range.end === today) ||
    streakRanges.find((range) => range.end === today - 1);

  return {
    currentDays: currentRange ? currentRange.end - currentRange.start + 1 : 0,
    bestDays,
  };
}

function getLocalDayNumber(timestamp) {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return null;
  return Math.floor(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000
  );
}

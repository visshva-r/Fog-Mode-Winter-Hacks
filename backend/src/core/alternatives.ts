import type { AlternativeTrain, LegPlan } from "./types.js";

export type TimetableEntry = {
  trainNo: string;
  trainName: string;
  fromStation: string;
  toStation: string;
  departureMinutes: number;
  arrivalMinutes: number;
};

const DAY_MINUTES = 24 * 60;

/**
 * Normalize a candidate departure relative to earliestDepartureMinutes so
 * overnight transfers (e.g. 23:40 arrival -> 01:00 departure) work cleanly.
 */
function forwardOffsetMinutes(
  candidateDep: number,
  earliestDep: number
): number {
  const baseMod = ((earliestDep % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
  let delta = candidateDep - baseMod;
  if (delta < -60) delta += DAY_MINUTES;
  return delta;
}

export function alignTimetableEntry(
  entry: TimetableEntry,
  earliestDepartureMinutes: number
): { departureMinutes: number; arrivalMinutes: number; waitMinutes: number } | null {
  const waitMinutes = forwardOffsetMinutes(
    entry.departureMinutes,
    earliestDepartureMinutes
  );
  if (waitMinutes < 0) return null;

  let travelMinutes = entry.arrivalMinutes - entry.departureMinutes;
  if (travelMinutes <= 0) travelMinutes += DAY_MINUTES;
  const departureMinutes = earliestDepartureMinutes + waitMinutes;
  return {
    departureMinutes,
    arrivalMinutes: departureMinutes + travelMinutes,
    waitMinutes,
  };
}

/**
 * Rank trains leaving transfer station after expected leg1 arrival + transfer buffer.
 */
export function rankAlternatives(
  timetable: TimetableEntry[],
  transferCode: string,
  destinationCode: string,
  earliestDepartureMinutes: number,
  transferMinutes: number,
  limit = 5
): AlternativeTrain[] {
  const candidates = timetable
    .filter(
      (t) => t.fromStation === transferCode && t.toStation === destinationCode
    )
    .map((t) => ({
      entry: t,
      waitMinutes: forwardOffsetMinutes(
        t.departureMinutes,
        earliestDepartureMinutes
      ),
    }))
    .filter((x) => x.waitMinutes >= 0 && x.waitMinutes <= 12 * 60);

  return candidates
    .map(({ entry: t, waitMinutes }) => {
      const aligned = alignTimetableEntry(t, earliestDepartureMinutes);
      if (!aligned) return null;
      const transferMarginMinutes = waitMinutes - transferMinutes;
      return {
        trainNo: t.trainNo,
        trainName: t.trainName,
        departureMinutes: aligned.departureMinutes,
        arrivalAtDestinationMinutes: aligned.arrivalMinutes,
        transferMarginMinutes,
        _wait: waitMinutes,
      };
    })
    .filter((candidate): candidate is NonNullable<typeof candidate> => candidate !== null)
    .sort((a, b) => {
      const aCatchable = a.transferMarginMinutes >= 0;
      const bCatchable = b.transferMarginMinutes >= 0;
      if (aCatchable !== bCatchable) return aCatchable ? -1 : 1;
      if (aCatchable) return a._wait - b._wait;
      return b.transferMarginMinutes - a.transferMarginMinutes;
    })
    .slice(0, limit)
    .map(({ _wait, ...rest }) => rest);
}

export function formatMinutesToClock(minutes: number): string {
  const m = ((minutes % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
  const h = Math.floor(m / 60);
  const min = m % 60;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

export function formatScheduleTime(minutes: number): string {
  const dayOffset = Math.floor(minutes / DAY_MINUTES);
  return `${formatMinutesToClock(minutes)}${
    dayOffset > 0 ? ` (+${dayOffset}d)` : ""
  }`;
}

export function defaultScheduledGapMinutes(
  leg1: LegPlan,
  leg2: LegPlan
): number {
  const diff = leg2.scheduledDepartureMinutes - leg1.scheduledArrivalMinutes;
  return ((diff % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
}

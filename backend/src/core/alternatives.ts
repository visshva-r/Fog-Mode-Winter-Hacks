import type { AlternativeTrain, LegPlan } from "./types.js";

export type TimetableEntry = {
  trainNo: string;
  trainName: string;
  fromStation: string;
  toStation: string;
  departureMinutes: number;
  arrivalMinutes: number;
};

/**
 * Rank trains leaving transfer station after expected leg1 arrival + transfer buffer.
 */
export function rankAlternatives(
  timetable: TimetableEntry[],
  transferCode: string,
  destinationCode: string,
  earliestDepartureMinutes: number,
  leg1DelayMinutes: number,
  transferMinutes: number,
  limit = 5
): AlternativeTrain[] {
  const candidates = timetable.filter(
    (t) =>
      t.fromStation === transferCode &&
      t.toStation === destinationCode &&
      t.departureMinutes >= earliestDepartureMinutes
  );

  return candidates
    .slice(0, 20)
    .map((t) => {
      const slack =
        t.departureMinutes -
        (earliestDepartureMinutes + transferMinutes + leg1DelayMinutes * 0.3);
      const catchProbability =
        slack > 25 ? 0.85 : slack > 10 ? 0.55 : slack > 0 ? 0.25 : 0.08;
      return {
        trainNo: t.trainNo,
        trainName: t.trainName,
        departureMinutes: t.departureMinutes,
        arrivalAtDestinationMinutes: t.arrivalMinutes,
        catchProbability: Math.min(0.95, catchProbability),
      };
    })
    .sort((a, b) => b.catchProbability - a.catchProbability)
    .slice(0, limit);
}

export function formatMinutesToClock(minutes: number): string {
  const m = ((minutes % (24 * 60)) + 24 * 60) % (24 * 60);
  const h = Math.floor(m / 60);
  const min = m % 60;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

export function defaultScheduledGapMinutes(leg1: LegPlan, leg2: LegPlan): number {
  return leg2.scheduledDepartureMinutes - leg1.scheduledArrivalMinutes;
}
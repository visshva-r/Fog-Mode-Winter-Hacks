import type { LegPlan } from "../core/types.js";
import type { TimetableEntry } from "../core/alternatives.js";
import timetable from "../../data/timetable.json" with { type: "json" };

export function leg2PlanFromTimetable(
  trainNo: string,
  fromStation: string,
  toStation: string
): LegPlan | null {
  const row = (timetable as TimetableEntry[]).find(
    (t) =>
      t.trainNo === trainNo &&
      t.fromStation === fromStation &&
      t.toStation === toStation
  );
  if (!row) return null;
  return {
    trainNo: row.trainNo,
    trainName: row.trainName,
    fromStation: row.fromStation,
    toStation: row.toStation,
    scheduledDepartureMinutes: row.departureMinutes,
    scheduledArrivalMinutes: row.arrivalMinutes,
  };
}
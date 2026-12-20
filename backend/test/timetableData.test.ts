import { describe, expect, it } from "vitest";
import timetable from "../data/timetable.json" with { type: "json" };
import type { TimetableEntry } from "../src/core/alternatives.js";

const entries = timetable as TimetableEntry[];

function findTrain(trainNo: string): TimetableEntry {
  const entry = entries.find((candidate) => candidate.trainNo === trainNo);
  if (!entry) throw new Error(`Missing timetable entry for ${trainNo}`);
  return entry;
}

describe("curated alternative timetable", () => {
  it("keeps the Delhi-Chandigarh schedules internally valid", () => {
    const chandigarhTrains = entries.filter(
      (entry) => entry.fromStation === "NDLS" && entry.toStation === "CDG"
    );
    expect(chandigarhTrains.length).toBeGreaterThanOrEqual(4);
    for (const entry of chandigarhTrains) {
      expect(entry.arrivalMinutes).toBeGreaterThan(entry.departureMinutes);
    }
    expect(findTrain("12011").departureMinutes).toBe(7 * 60 + 40);
    expect(findTrain("12011").arrivalMinutes).toBe(10 * 60 + 59);
    expect(findTrain("12045")).toMatchObject({
      departureMinutes: 19 * 60 + 15,
      arrivalMinutes: 22 * 60 + 35,
    });
  });

  it("uses the checked New Delhi-Amritsar departures for recommendations", () => {
    expect(findTrain("12029")).toMatchObject({
      fromStation: "NDLS",
      toStation: "ASR",
      departureMinutes: 7 * 60 + 20,
      arrivalMinutes: 13 * 60 + 30,
    });
    expect(findTrain("22487")).toMatchObject({
      fromStation: "NDLS",
      toStation: "ASR",
      departureMinutes: 15 * 60 + 15,
      arrivalMinutes: 20 * 60 + 45,
    });
  });
});

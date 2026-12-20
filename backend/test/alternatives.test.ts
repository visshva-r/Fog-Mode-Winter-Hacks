import { describe, expect, it } from "vitest";
import {
  defaultScheduledGapMinutes,
  formatMinutesToClock,
  formatScheduleTime,
  rankAlternatives,
  type TimetableEntry,
} from "../src/core/alternatives.js";

const sampleTimetable: TimetableEntry[] = [
  {
    trainNo: "12005",
    trainName: "Kalka Shatabdi",
    fromStation: "NDLS",
    toStation: "CDG",
    departureMinutes: 17 * 60 + 15,
    arrivalMinutes: 20 * 60 + 30,
  },
  {
    trainNo: "12045",
    trainName: "NDLS-CDG Shatabdi",
    fromStation: "NDLS",
    toStation: "CDG",
    departureMinutes: 19 * 60 + 15,
    arrivalMinutes: 22 * 60 + 35,
  },
  {
    trainNo: "12011",
    trainName: "Kalka Shatabdi",
    fromStation: "NDLS",
    toStation: "CDG",
    departureMinutes: 7 * 60 + 40,
    arrivalMinutes: 10 * 60 + 59,
  },
];

describe("alternatives & clock helpers", () => {
  it("computes scheduled gap with midnight wraparound", () => {
    const overnightGap = defaultScheduledGapMinutes(
      {
        trainNo: "12420",
        fromStation: "LKO",
        toStation: "NDLS",
        scheduledDepartureMinutes: 22 * 60,
        scheduledArrivalMinutes: 23 * 60 + 50,
      },
      {
        trainNo: "12057",
        fromStation: "NDLS",
        toStation: "CDG",
        scheduledDepartureMinutes: 1 * 60 + 10,
        scheduledArrivalMinutes: 5 * 60 + 20,
      }
    );
    expect(overnightGap).toBe(80);
  });

  it("ranks post-midnight alternatives smoothly instead of dropping overnight options", () => {
    const nightTable: TimetableEntry[] = [
      {
        trainNo: "20001",
        trainName: "Late Connect",
        fromStation: "NDLS",
        toStation: "CDG",
        departureMinutes: 0 * 60 + 35,
        arrivalMinutes: 4 * 60 + 30,
      },
      {
        trainNo: "20002",
        trainName: "Early Dawn Express",
        fromStation: "NDLS",
        toStation: "CDG",
        departureMinutes: 2 * 60 + 15,
        arrivalMinutes: 6 * 60 + 10,
      },
    ];

    const ranked = rankAlternatives(
      nightTable,
      "NDLS",
      "CDG",
      23 * 60 + 45,
      14,
      5
    );
    expect(ranked.length).toBe(2);
    expect(ranked[0].trainNo).toBe("20001");
    expect(ranked[0].departureMinutes).toBe(24 * 60 + 35);
    expect(ranked[0].arrivalAtDestinationMinutes).toBe(28 * 60 + 30);
    expect(ranked[0].transferMarginMinutes).toBe(36);
  });

  it("ranks the earliest catchable timetable alternative first", () => {
    const ranked = rankAlternatives(
      sampleTimetable,
      "NDLS",
      "CDG",
      16 * 60 + 40,
      14,
      5
    );
    expect(ranked.map((t) => t.trainNo)).toContain("12045");
    expect(ranked[0].trainNo).toBe("12005");
    expect(ranked[0].transferMarginMinutes).toBe(21);
  });

  it("orders non-catchable options by how close they are to the transfer requirement", () => {
    const ranked = rankAlternatives(
      sampleTimetable,
      "NDLS",
      "CDG",
      17 * 60 + 7,
      14,
      5
    );

    expect(ranked[0].trainNo).toBe("12045");
    expect(ranked[0].transferMarginMinutes).toBeGreaterThan(0);
    expect(ranked[1].trainNo).toBe("12005");
    expect(ranked[1].transferMarginMinutes).toBe(-6);
  });

  it("formats clock minutes cleanly past 24:00", () => {
    expect(formatMinutesToClock(25 * 60 + 5)).toBe("01:05");
    expect(formatMinutesToClock(-15)).toBe("23:45");
    expect(formatScheduleTime(25 * 60 + 5)).toBe("01:05 (+1d)");
  });
});

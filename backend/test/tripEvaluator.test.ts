import { describe, expect, it } from "vitest";
import {
  evaluateTrip,
  switchTripLeg2,
  type TripRecord,
} from "../src/services/tripEvaluator.js";
import type { TrainStatusProvider } from "../src/providers/types.js";

describe("trip evaluation service dates", () => {
  it("queries an overnight leg using the next calendar date", async () => {
    const calls: { trainNo: string; date: string }[] = [];
    const provider: TrainStatusProvider = {
      mode: "live",
      async getRunStatus(trainNo, journeyDateIso) {
        calls.push({ trainNo, date: journeyDateIso });
        return {
          trainNo,
          delayMinutes: 0,
          reportAgeMinutes: 5,
        };
      },
    };
    const trip: TripRecord = {
      tripId: "overnight-trip",
      leg1: {
        trainNo: "12417",
        trainName: "Prayagraj Express",
        fromStation: "PRYJ",
        toStation: "NDLS",
        scheduledDepartureMinutes: 1330,
        scheduledArrivalMinutes: 1875,
      },
      leg2: {
        trainNo: "12011",
        trainName: "Kalka Shatabdi",
        fromStation: "NDLS",
        toStation: "CDG",
        scheduledDepartureMinutes: 1900,
        scheduledArrivalMinutes: 2099,
      },
      traveller: { heavyLuggage: false, elderlyOrKids: false },
      journeyDateIso: "2026-12-18",
      state: "SAFE",
      consecutiveAtRisk: 0,
      consecutiveWatch: 0,
      activeAlert: false,
      alerts: [],
      provider: "live",
      monitoringActive: true,
      accessTokenHash: "0".repeat(64),
      createdAt: "2026-12-18T00:00:00.000Z",
      updatedAt: "2026-12-18T00:00:00.000Z",
    };

    await evaluateTrip(trip, provider);

    expect(calls).toEqual([
      { trainNo: "12417", date: "2026-12-18" },
      { trainNo: "12011", date: "2026-12-19" },
    ]);
  });

  it("keeps a replacement leg on the correct day after an overnight arrival", () => {
    const trip: TripRecord = {
      tripId: "overnight-trip",
      leg1: {
        trainNo: "12417",
        trainName: "Prayagraj Express",
        fromStation: "PRYJ",
        toStation: "NDLS",
        scheduledDepartureMinutes: 1330,
        scheduledArrivalMinutes: 1875,
      },
      leg2: {
        trainNo: "12011",
        trainName: "Kalka Shatabdi",
        fromStation: "NDLS",
        toStation: "CDG",
        scheduledDepartureMinutes: 1900,
        scheduledArrivalMinutes: 2099,
      },
      traveller: { heavyLuggage: false, elderlyOrKids: false },
      journeyDateIso: "2026-12-18",
      state: "SAFE",
      consecutiveAtRisk: 0,
      consecutiveWatch: 0,
      activeAlert: false,
      alerts: [],
      provider: "live",
      monitoringActive: true,
      accessTokenHash: "0".repeat(64),
      createdAt: "2026-12-18T00:00:00.000Z",
      updatedAt: "2026-12-18T00:00:00.000Z",
    };

    const switched = switchTripLeg2(trip, "12057");

    expect(switched?.leg2.scheduledDepartureMinutes).toBe(24 * 60 + 14 * 60 + 35);
    expect(switched?.leg2.scheduledArrivalMinutes).toBe(24 * 60 + 18 * 60 + 47);
  });
});

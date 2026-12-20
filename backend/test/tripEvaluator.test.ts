import { describe, expect, it } from "vitest";
import {
  evaluateTrip,
  hasSwitchableAlternative,
  switchTripLeg2,
  type TripRecord,
} from "../src/services/tripEvaluator.js";
import type { TrainStatusProvider } from "../src/providers/types.js";

describe("trip evaluation service dates", () => {
  it("uses the latest freshness-bounded arrival when ranking switchable backups", async () => {
    const provider: TrainStatusProvider = {
      mode: "live",
      async getRunStatus(trainNo) {
        return {
          trainNo,
          delayMinutes: 0,
          reportAgeMinutes: trainNo === "12303" ? 15 : 5,
        };
      },
    };
    const trip: TripRecord = {
      tripId: "tight-alternative",
      leg1: {
        trainNo: "12303",
        trainName: "Poorva Express",
        fromStation: "CNB",
        toStation: "NDLS",
        scheduledDepartureMinutes: 7,
        scheduledArrivalMinutes: 365,
      },
      leg2: {
        trainNo: "12029",
        trainName: "Swarn Shatabdi",
        fromStation: "NDLS",
        toStation: "ASR",
        scheduledDepartureMinutes: 440,
        scheduledArrivalMinutes: 810,
      },
      traveller: { heavyLuggage: false, elderlyOrKids: false },
      journeyDateIso: "2026-12-21",
      state: "SAFE",
      consecutiveAtRisk: 0,
      consecutiveWatch: 0,
      activeAlert: false,
      alerts: [],
      provider: "live",
      monitoringActive: true,
      transferMinutesOverride: 32,
      accessTokenHash: "0".repeat(64),
      createdAt: "2026-12-21T00:00:00.000Z",
      updatedAt: "2026-12-21T00:00:00.000Z",
    };

    const { result } = await evaluateTrip(trip, provider);
    const tightBackup = result.alternatives.find(
      (alternative) => alternative.trainNo === "12497"
    );

    expect(result.risk.expectedBufferMinutes).toBeGreaterThan(0);
    expect(tightBackup?.transferMarginMinutes).toBe(-5);
    await expect(hasSwitchableAlternative(trip, "12497", provider)).resolves.toBe(
      false
    );
  });

  it("does not recommend any backup when the first leg is cancelled", async () => {
    const provider: TrainStatusProvider = {
      mode: "live",
      async getRunStatus(trainNo) {
        return {
          trainNo,
          delayMinutes: trainNo === "12303" ? 999 : 0,
          reportAgeMinutes: 5,
          cancelled: trainNo === "12303",
        };
      },
    };
    const trip: TripRecord = {
      tripId: "cancelled-first-leg",
      leg1: {
        trainNo: "12303",
        fromStation: "CNB",
        toStation: "NDLS",
        scheduledDepartureMinutes: 7,
        scheduledArrivalMinutes: 365,
      },
      leg2: {
        trainNo: "12029",
        fromStation: "NDLS",
        toStation: "ASR",
        scheduledDepartureMinutes: 440,
        scheduledArrivalMinutes: 810,
      },
      traveller: { heavyLuggage: false, elderlyOrKids: false },
      journeyDateIso: "2026-12-21",
      state: "SAFE",
      consecutiveAtRisk: 0,
      consecutiveWatch: 0,
      activeAlert: false,
      alerts: [],
      provider: "live",
      monitoringActive: true,
      accessTokenHash: "0".repeat(64),
      createdAt: "2026-12-21T00:00:00.000Z",
      updatedAt: "2026-12-21T00:00:00.000Z",
    };

    const { result } = await evaluateTrip(trip, provider);

    expect(result.alert.state).toBe("MISSED");
    expect(result.alternatives).toEqual([]);
  });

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

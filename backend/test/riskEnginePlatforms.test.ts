import { describe, expect, it } from "vitest";
import { evaluateConnectionRisk } from "../src/core/riskEngine.js";
import { getTransferProfile } from "../src/services/tripEvaluator.js";

function transferMinutesForPlatforms(
  arrivalPlatform?: string,
  departurePlatform?: string
): number {
  const transfer = getTransferProfile("NDLS");
  const result = evaluateConnectionRisk({
    leg1: {
      trainNo: "12417",
      fromStation: "PRYJ",
      toStation: "NDLS",
      scheduledDepartureMinutes: 1330,
      scheduledArrivalMinutes: 1875,
    },
    leg2: {
      trainNo: "12011",
      fromStation: "NDLS",
      toStation: "CDG",
      scheduledDepartureMinutes: 1900,
      scheduledArrivalMinutes: 2099,
    },
    leg1Status: {
      trainNo: "12417",
      delayMinutes: 0,
      reportAgeMinutes: 0,
      platform: arrivalPlatform,
    },
    leg2Status: {
      trainNo: "12011",
      delayMinutes: 0,
      reportAgeMinutes: 0,
      platform: departurePlatform,
    },
    traveller: { heavyLuggage: false, elderlyOrKids: false },
    transfer,
    scheduledGapMinutes: 25,
  });
  return result.transferMinutesUsed;
}

describe("platform-aware transfer buffer", () => {
  const transfer = getTransferProfile("NDLS");

  it("uses the shorter buffer only when both platform labels match", () => {
    expect(transferMinutesForPlatforms("Platform 1", "PF-1")).toBe(
      transfer.baseTransferMinutes
    );
    expect(transferMinutesForPlatforms("Platform 1", "Platform 2")).toBe(
      transfer.worstCaseTransferMinutes
    );
  });

  it("uses the worst-case buffer when either platform is unknown", () => {
    expect(transferMinutesForPlatforms("Platform 1", undefined)).toBe(
      transfer.worstCaseTransferMinutes
    );
  });
});

import { describe, expect, it } from "vitest";
import { evaluateConnectionRisk } from "../src/core/riskEngine.js";
import type { RiskInput } from "../src/core/types.js";

const baseInput: RiskInput = {
  leg1: {
    trainNo: "12303",
    fromStation: "LKO",
    toStation: "NDLS",
    scheduledDepartureMinutes: 360,
    scheduledArrivalMinutes: 780,
  },
  leg2: {
    trainNo: "12005",
    fromStation: "NDLS",
    toStation: "CDG",
    scheduledDepartureMinutes: 870,
    scheduledArrivalMinutes: 990,
  },
  leg1Status: { trainNo: "12303", delayMinutes: 0, reportAgeMinutes: 5 },
  leg2Status: { trainNo: "12005", delayMinutes: 0, reportAgeMinutes: 5 },
  transfer: {
    code: "NDLS",
    name: "New Delhi",
    baseTransferMinutes: 14,
    worstCaseTransferMinutes: 26,
  },
  traveller: { heavyLuggage: false, elderlyOrKids: false },
  scheduledGapMinutes: 90,
};

describe("evaluateConnectionRisk", () => {
  it("high probability when both on time with comfortable gap", () => {
    const r = evaluateConnectionRisk(baseInput);
    expect(r.connectionProbability).toBeGreaterThan(0.75);
    expect(r.expectedBufferMinutes).toBeGreaterThan(60);
  });

  it("drops when leg1 delay eats connection buffer", () => {
    const r = evaluateConnectionRisk({
      ...baseInput,
      leg1Status: { trainNo: "12303", delayMinutes: 85, reportAgeMinutes: 8 },
      leg2Status: { trainNo: "12005", delayMinutes: 10, reportAgeMinutes: 6 },
    });
    expect(r.connectionProbability).toBeLessThan(0.4);
  });

  it("recovers partially when leg2 is also delayed", () => {
    const badLeg1 = evaluateConnectionRisk({
      ...baseInput,
      leg1Status: { trainNo: "12303", delayMinutes: 70, reportAgeMinutes: 8 },
      leg2Status: { trainNo: "12005", delayMinutes: 5, reportAgeMinutes: 6 },
    });
    const bothLate = evaluateConnectionRisk({
      ...baseInput,
      leg1Status: { trainNo: "12303", delayMinutes: 70, reportAgeMinutes: 8 },
      leg2Status: { trainNo: "12005", delayMinutes: 55, reportAgeMinutes: 6 },
    });
    expect(bothLate.expectedBufferMinutes).toBeGreaterThan(
      badLeg1.expectedBufferMinutes
    );
    expect(bothLate.connectionProbability).toBeGreaterThanOrEqual(
      badLeg1.connectionProbability
    );
  });
});
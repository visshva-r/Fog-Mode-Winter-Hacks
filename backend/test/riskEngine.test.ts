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

  it("probability aligns with positive buffer (no 8% cliff with +20 min buffer)", () => {
    const r = evaluateConnectionRisk({
      ...baseInput,
      leg1Status: { trainNo: "12303", delayMinutes: 40, reportAgeMinutes: 10 },
      leg2Status: { trainNo: "12005", delayMinutes: 35, reportAgeMinutes: 8 },
    });
    expect(r.expectedBufferMinutes).toBeGreaterThan(15);
    expect(r.connectionProbability).toBeGreaterThan(0.25);
  });

  it("fog-day peak frame: positive buffer stays above cliff (not 8%)", () => {
    const r = evaluateConnectionRisk({
      ...baseInput,
      leg1Status: { trainNo: "12303", delayMinutes: 92, reportAgeMinutes: 35 },
      leg2Status: { trainNo: "12005", delayMinutes: 45, reportAgeMinutes: 14 },
    });
    expect(r.expectedBufferMinutes).toBeGreaterThan(10);
    expect(r.connectionProbability).toBeGreaterThan(0.2);
    expect(r.connectionProbability).toBeLessThan(0.85);
  });

  it("smooth decay: worse delays never increase probability", () => {
    const mild = evaluateConnectionRisk({
      ...baseInput,
      leg1Status: { trainNo: "12303", delayMinutes: 42, reportAgeMinutes: 8 },
      leg2Status: { trainNo: "12005", delayMinutes: 12, reportAgeMinutes: 7 },
    });
    const severe = evaluateConnectionRisk({
      ...baseInput,
      leg1Status: { trainNo: "12303", delayMinutes: 78, reportAgeMinutes: 22 },
      leg2Status: { trainNo: "12005", delayMinutes: 38, reportAgeMinutes: 9 },
    });
    expect(severe.connectionProbability).toBeLessThan(mild.connectionProbability);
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
    expect(bothLate.connectionProbability).toBeGreaterThan(
      badLeg1.connectionProbability
    );
  });
});
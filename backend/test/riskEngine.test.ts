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
  it("returns an ordered positive buffer range when both trains are on time", () => {
    const r = evaluateConnectionRisk(baseInput);
    expect(r.expectedBufferMinutes).toBeGreaterThan(60);
    expect(r.worstCaseBufferMinutes).toBeGreaterThan(0);
    expect(r.worstCaseBufferMinutes).toBeLessThanOrEqual(
      r.expectedBufferMinutes
    );
    expect(r.expectedBufferMinutes).toBeLessThanOrEqual(
      r.bestCaseBufferMinutes
    );
  });

  it("drops when leg1 delay eats connection buffer", () => {
    const r = evaluateConnectionRisk({
      ...baseInput,
      leg1Status: { trainNo: "12303", delayMinutes: 85, reportAgeMinutes: 8 },
      leg2Status: { trainNo: "12005", delayMinutes: 10, reportAgeMinutes: 6 },
    });
    expect(r.expectedBufferMinutes).toBeLessThan(0);
    expect(r.worstCaseBufferMinutes).toBeLessThan(0);
    expect(r.bestCaseBufferMinutes).toBeGreaterThan(0);
  });

  it("keeps all buffer bounds positive when the connection has ample slack", () => {
    const r = evaluateConnectionRisk({
      ...baseInput,
      leg1Status: { trainNo: "12303", delayMinutes: 40, reportAgeMinutes: 10 },
      leg2Status: { trainNo: "12005", delayMinutes: 35, reportAgeMinutes: 8 },
    });
    expect(r.expectedBufferMinutes).toBeGreaterThan(15);
    expect(r.worstCaseBufferMinutes).toBeGreaterThan(0);
  });

  it("represents a positive expected margin with a pessimistic miss as uncertain", () => {
    const r = evaluateConnectionRisk({
      ...baseInput,
      leg1Status: { trainNo: "12303", delayMinutes: 92, reportAgeMinutes: 35 },
      leg2Status: { trainNo: "12005", delayMinutes: 45, reportAgeMinutes: 14 },
    });
    expect(r.expectedBufferMinutes).toBeGreaterThan(10);
    expect(r.worstCaseBufferMinutes).toBeLessThan(0);
    expect(r.bestCaseBufferMinutes).toBeGreaterThan(0);
  });

  it("worse first-train delays never improve any buffer bound", () => {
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
    expect(severe.expectedBufferMinutes).toBeLessThan(
      mild.expectedBufferMinutes
    );
    expect(severe.worstCaseBufferMinutes).toBeLessThan(
      mild.worstCaseBufferMinutes
    );
  });

  it("a delayed second train creates more transfer margin", () => {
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
  });

  it("reduces the worst-case walk time only when known platforms match", () => {
    const unknown = evaluateConnectionRisk(baseInput);
    const oneKnown = evaluateConnectionRisk({
      ...baseInput,
      leg2Status: {
        trainNo: "12005",
        delayMinutes: 0,
        reportAgeMinutes: 5,
        platform: "PF 12",
      },
    });
    const bothKnown = evaluateConnectionRisk({
      ...baseInput,
      leg1: { ...baseInput.leg1, platform: "PF 4" },
      leg2: { ...baseInput.leg2, platform: "Platform 4" },
    });
    const differentPlatforms = evaluateConnectionRisk({
      ...baseInput,
      leg1: { ...baseInput.leg1, platform: "PF 4" },
      leg2: { ...baseInput.leg2, platform: "PF 12" },
    });
    expect(oneKnown.transferMinutesUsed).toBe(unknown.transferMinutesUsed);
    expect(bothKnown.transferMinutesUsed).toBeLessThan(
      unknown.transferMinutesUsed
    );
    expect(differentPlatforms.transferMinutesUsed).toBe(
      unknown.transferMinutesUsed
    );
  });

  it("treats a cancelled leg as impossible in every modeled scenario", () => {
    const cancelled = evaluateConnectionRisk({
      ...baseInput,
      leg1Status: {
        trainNo: "12303",
        delayMinutes: 0,
        reportAgeMinutes: 5,
        cancelled: true,
      },
    });
    expect(cancelled.expectedBufferMinutes).toBe(-999);
    expect(cancelled.worstCaseBufferMinutes).toBe(-999);
    expect(cancelled.bestCaseBufferMinutes).toBe(-999);
  });

  it("uses a manual base transfer override and still adds traveller needs", () => {
    const r = evaluateConnectionRisk({
      ...baseInput,
      traveller: { heavyLuggage: true, elderlyOrKids: true },
      transferMinutesOverride: 20,
    });

    expect(r.transferMinutesUsed).toBe(30);
  });

  it("increases the modeled buffer range as report freshness uncertainty grows", () => {
    const fresh = evaluateConnectionRisk(baseInput);
    const stale = evaluateConnectionRisk({
      ...baseInput,
      leg1Status: { ...baseInput.leg1Status, reportAgeMinutes: 31 },
      leg2Status: { ...baseInput.leg2Status, reportAgeMinutes: 31 },
    });

    expect(stale.worstCaseBufferMinutes).toBeLessThan(
      fresh.worstCaseBufferMinutes
    );
    expect(stale.bestCaseBufferMinutes).toBeGreaterThan(
      fresh.bestCaseBufferMinutes
    );
  });

  it("never places leg2 earliest departure before scheduled departure", () => {
    const r = evaluateConnectionRisk({
      ...baseInput,
      leg2Status: { trainNo: "12005", delayMinutes: 2, reportAgeMinutes: 45 },
    });
    expect(r.leg2DepartureWindow.earliest).toBeGreaterThanOrEqual(
      baseInput.leg2.scheduledDepartureMinutes
    );
  });
});

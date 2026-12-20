import { describe, expect, it } from "vitest";
import { decideAlert } from "../src/core/alertPolicy.js";
import type { RiskResult } from "../src/core/types.js";

const riskAt: RiskResult = {
  expectedBufferMinutes: -8,
  worstCaseBufferMinutes: -20,
  bestCaseBufferMinutes: 5,
  transferMinutesUsed: 14,
  uncertaintyMinutes: 12,
  leg1ArrivalWindow: { earliest: 0, latest: 0 },
  leg2DepartureWindow: { earliest: 0, latest: 0 },
};

const riskSafe: RiskResult = {
  ...riskAt,
  expectedBufferMinutes: 35,
  worstCaseBufferMinutes: 20,
  bestCaseBufferMinutes: 50,
};

const fresh = { trainNo: "1", delayMinutes: 40, reportAgeMinutes: 8 };
const stale = { trainNo: "1", delayMinutes: 40, reportAgeMinutes: 45 };

describe("decideAlert", () => {
  it("requires two evaluations before AT_RISK notify", () => {
    const first = decideAlert({
      previousState: "SAFE",
      consecutiveAtRisk: 0,
      consecutiveWatch: 0,
      risk: riskAt,
      leg1Status: fresh,
      leg2Status: fresh,
    });
    expect(first.shouldNotify).toBe(false);
    const second = decideAlert({
      previousState: first.state,
      consecutiveAtRisk: first.consecutiveAtRisk,
      consecutiveWatch: first.consecutiveWatch,
      risk: riskAt,
      leg1Status: fresh,
      leg2Status: fresh,
    });
    expect(second.shouldNotify).toBe(true);
    expect(second.state).toBe("AT_RISK");
  });

  it("does not escalate on stale-only data", () => {
    const d = decideAlert({
      previousState: "SAFE",
      consecutiveAtRisk: 1,
      consecutiveWatch: 0,
      risk: riskAt,
      leg1Status: stale,
      leg2Status: stale,
    });
    expect(d.shouldNotify).toBe(false);
    expect(d.state).toBe("SAFE");
  });

  it("notifies on recovery to SAFE", () => {
    const d = decideAlert({
      previousState: "AT_RISK",
      consecutiveAtRisk: 0,
      consecutiveWatch: 0,
      activeAlert: true,
      risk: riskSafe,
      leg1Status: fresh,
      leg2Status: fresh,
    });
    expect(d.shouldNotify).toBe(true);
    expect(d.state).toBe("SAFE");
    expect(d.activeAlert).toBe(false);
  });

  it("holds streak on stale data and blocks stale recovery to SAFE", () => {
    const staleHold = decideAlert({
      previousState: "WATCH",
      consecutiveAtRisk: 1,
      consecutiveWatch: 1,
      activeAlert: true,
      risk: riskAt,
      leg1Status: stale,
      leg2Status: stale,
    });
    expect(staleHold.state).toBe("WATCH");
    expect(staleHold.consecutiveAtRisk).toBe(1);
    expect(staleHold.shouldNotify).toBe(false);

    const staleRecovery = decideAlert({
      previousState: "AT_RISK",
      consecutiveAtRisk: 0,
      consecutiveWatch: 0,
      activeAlert: true,
      risk: riskSafe,
      leg1Status: stale,
      leg2Status: stale,
    });
    expect(staleRecovery.state).toBe("AT_RISK");
    expect(staleRecovery.shouldNotify).toBe(false);
  });

  it("gradual recovery AT_RISK -> WATCH -> SAFE preserves activeAlert and recovers", () => {
    const watchRisk: RiskResult = {
      ...riskAt,
      expectedBufferMinutes: 12,
      worstCaseBufferMinutes: -2,
      bestCaseBufferMinutes: 25,
    };
    const step1 = decideAlert({
      previousState: "AT_RISK",
      consecutiveAtRisk: 0,
      consecutiveWatch: 0,
      activeAlert: true,
      risk: watchRisk,
      leg1Status: fresh,
      leg2Status: fresh,
    });
    expect(step1.state).toBe("WATCH");
    expect(step1.activeAlert).toBe(true);
    expect(step1.shouldNotify).toBe(false);

    const step2 = decideAlert({
      previousState: step1.state,
      consecutiveAtRisk: step1.consecutiveAtRisk,
      consecutiveWatch: step1.consecutiveWatch,
      activeAlert: step1.activeAlert,
      risk: riskSafe,
      leg1Status: fresh,
      leg2Status: fresh,
    });
    expect(step2.state).toBe("SAFE");
    expect(step2.shouldNotify).toBe(true);
    expect(step2.reason).toBe("Connection recovered");
    expect(step2.activeAlert).toBe(false);
  });

  it("alternating WATCH then AT_RISK escalates instead of deadlocking at SAFE", () => {
    const watchRisk: RiskResult = {
      ...riskAt,
      expectedBufferMinutes: 10,
      worstCaseBufferMinutes: -2,
      bestCaseBufferMinutes: 25,
    };
    const t1 = decideAlert({
      previousState: "SAFE",
      consecutiveAtRisk: 0,
      consecutiveWatch: 0,
      risk: watchRisk,
      leg1Status: fresh,
      leg2Status: fresh,
    });
    expect(t1.state).toBe("SAFE");
    expect(t1.consecutiveWatch).toBe(1);

    const t2 = decideAlert({
      previousState: t1.state,
      consecutiveAtRisk: t1.consecutiveAtRisk,
      consecutiveWatch: t1.consecutiveWatch,
      risk: riskAt,
      leg1Status: fresh,
      leg2Status: fresh,
    });
    expect(t2.state).toBe("AT_RISK");
    expect(t2.shouldNotify).toBe(true);
  });

  it("cancelled train immediately notifies MISSED even when telemetry is stale", () => {
    const d = decideAlert({
      previousState: "SAFE",
      consecutiveAtRisk: 0,
      consecutiveWatch: 0,
      risk: {
        ...riskAt,
        expectedBufferMinutes: -999,
        worstCaseBufferMinutes: -999,
        bestCaseBufferMinutes: -999,
      },
      leg1Status: { ...stale, cancelled: true },
      leg2Status: stale,
    });
    expect(d.state).toBe("MISSED");
    expect(d.shouldNotify).toBe(true);
    expect(d.activeAlert).toBe(true);
  });
});

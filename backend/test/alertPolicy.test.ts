import { describe, expect, it } from "vitest";
import { decideAlert } from "../src/core/alertPolicy.js";
import type { RiskResult } from "../src/core/types.js";

const riskAt: RiskResult = {
  connectionProbability: 0.25,
  expectedBufferMinutes: -8,
  transferMinutesUsed: 14,
  uncertaintyMinutes: 12,
  leg1ArrivalWindow: { earliest: 0, latest: 0 },
  leg2DepartureWindow: { earliest: 0, latest: 0 },
};

const riskSafe: RiskResult = {
  ...riskAt,
  connectionProbability: 0.88,
  expectedBufferMinutes: 35,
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
      risk: riskSafe,
      leg1Status: fresh,
      leg2Status: fresh,
    });
    expect(d.shouldNotify).toBe(true);
    expect(d.state).toBe("SAFE");
  });
});
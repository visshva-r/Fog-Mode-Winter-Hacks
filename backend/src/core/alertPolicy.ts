import type {
  AlertDecision,
  AlertPolicyInput,
  ConnectionState,
} from "./types.js";

const STALE_ONLY_THRESHOLD_MIN = 30;

function stateFromBuffer(risk: AlertPolicyInput["risk"]): ConnectionState {
  if (risk.bestCaseBufferMinutes < 0) return "MISSED";
  if (risk.expectedBufferMinutes < 0) return "AT_RISK";
  if (risk.worstCaseBufferMinutes < 0) return "WATCH";
  return "SAFE";
}

function formatSignedMinutes(minutes: number): string {
  const rounded = Math.round(minutes);
  return `${rounded > 0 ? "+" : ""}${rounded}`;
}

function bufferExplanation(risk: AlertPolicyInput["risk"]): string {
  return `expected ${formatSignedMinutes(risk.expectedBufferMinutes)} min; modeled range ${formatSignedMinutes(risk.worstCaseBufferMinutes)} to ${formatSignedMinutes(risk.bestCaseBufferMinutes)} min`;
}

function severityRank(s: ConnectionState): number {
  switch (s) {
    case "SAFE":
      return 0;
    case "WATCH":
      return 1;
    case "AT_RISK":
      return 2;
    case "MISSED":
      return 3;
  }
}

/**
 * Hysteresis: escalate after 2 confirming evals; hold on stale-only data;
 * notify on recovery to SAFE even after gradual AT_RISK -> WATCH -> SAFE easing.
 */
export function decideAlert(input: AlertPolicyInput): AlertDecision {
  const { risk, leg1Status, leg2Status, previousState } = input;
  let consecutiveAtRisk = input.consecutiveAtRisk;
  let consecutiveWatch = input.consecutiveWatch;
  let activeAlert = input.activeAlert ?? severityRank(previousState) >= 2;

  if (leg1Status.cancelled || leg2Status.cancelled) {
    const shouldNotify = previousState !== "MISSED";
    return {
      state: "MISSED",
      shouldNotify,
      reason: shouldNotify ? "Train cancelled — connection missed" : "Cancelled",
      consecutiveAtRisk: consecutiveAtRisk + 1,
      consecutiveWatch: 0,
      activeAlert: true,
    };
  }

  const bothVeryStale =
    leg1Status.reportAgeMinutes > STALE_ONLY_THRESHOLD_MIN &&
    leg2Status.reportAgeMinutes > STALE_ONLY_THRESHOLD_MIN;

  const proposed = stateFromBuffer(risk);

  if (bothVeryStale) {
    return {
      state: previousState,
      shouldNotify: false,
      reason: "Stale data only; holding previous state",
      consecutiveAtRisk,
      consecutiveWatch,
      activeAlert,
    };
  }

  if (proposed === "AT_RISK" || proposed === "MISSED") {
    consecutiveAtRisk += 1;
    consecutiveWatch = 0;
  } else if (proposed === "WATCH") {
    consecutiveWatch += 1;
    consecutiveAtRisk = 0;
  } else {
    consecutiveAtRisk = 0;
    consecutiveWatch = 0;
  }

  let state = proposed;
  let shouldNotify = false;
  let reason = "Stable";

  const prevRank = severityRank(previousState);
  const newRank = severityRank(proposed);

  if (newRank > prevRank) {
    if (
      (proposed === "AT_RISK" || proposed === "MISSED") &&
      (consecutiveAtRisk >= 2 ||
        input.consecutiveWatch + consecutiveAtRisk >= 2)
    ) {
      state = proposed;
      shouldNotify = true;
      activeAlert = true;
      reason = `Escalated to ${proposed} (${bufferExplanation(risk)})`;
    } else if (
      proposed === "WATCH" &&
      (consecutiveWatch >= 2 ||
        input.consecutiveAtRisk + consecutiveWatch >= 2)
    ) {
      state = proposed;
      shouldNotify = true;
      reason = `Watching connection (${bufferExplanation(risk)})`;
    } else {
      state = previousState;
      reason = "Waiting for confirming evaluation";
    }
  } else if (newRank < prevRank && proposed === "SAFE" && activeAlert) {
    state = "SAFE";
    shouldNotify = true;
    activeAlert = false;
    reason = "Connection recovered";
  } else if (newRank < prevRank) {
    state = proposed;
    reason =
      proposed === "SAFE"
        ? "Returned to SAFE"
        : `Risk eased to ${proposed}`;
  } else if (proposed === previousState) {
    state = proposed;
    reason = "Stable";
  }

  return {
    state,
    shouldNotify,
    reason,
    consecutiveAtRisk,
    consecutiveWatch,
    activeAlert,
  };
}

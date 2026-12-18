import type {
  AlertDecision,
  AlertPolicyInput,
  ConnectionState,
} from "./types.js";

const STALE_ONLY_THRESHOLD_MIN = 30;

function stateFromProbability(p: number): ConnectionState {
  if (p < 0.12) return "MISSED";
  if (p < 0.45) return "AT_RISK";
  if (p < 0.7) return "WATCH";
  return "SAFE";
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
 * Hysteresis: escalate after 2 confirming evals for AT_RISK/MISSED;
 * notify on recovery to SAFE from AT_RISK/MISSED; no alert on stale-only data.
 */
export function decideAlert(input: AlertPolicyInput): AlertDecision {
  const { risk, leg1Status, leg2Status, previousState } = input;
  let consecutiveAtRisk = input.consecutiveAtRisk;
  let consecutiveWatch = input.consecutiveWatch;

  const bothVeryStale =
    leg1Status.reportAgeMinutes > STALE_ONLY_THRESHOLD_MIN &&
    leg2Status.reportAgeMinutes > STALE_ONLY_THRESHOLD_MIN;

  const proposed = stateFromProbability(risk.connectionProbability);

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
  let reason = "No change";

  if (bothVeryStale && proposed !== "SAFE") {
    state = previousState;
    shouldNotify = false;
    reason = "Stale data only; holding previous state";
    return {
      state,
      shouldNotify,
      reason,
      consecutiveAtRisk,
      consecutiveWatch,
    };
  }

  const prevRank = severityRank(previousState);
  const newRank = severityRank(proposed);

  if (newRank > prevRank) {
    if (
      (proposed === "AT_RISK" || proposed === "MISSED") &&
      consecutiveAtRisk >= 2
    ) {
      state = proposed;
      shouldNotify = true;
      reason = `Escalated to ${proposed} (${Math.round(risk.connectionProbability * 100)}% make-it chance)`;
    } else if (proposed === "WATCH" && consecutiveWatch >= 2) {
      state = proposed;
      shouldNotify = true;
      reason = `Watching connection (${Math.round(risk.connectionProbability * 100)}% make-it chance)`;
    } else {
      state = previousState;
      reason = "Waiting for confirming evaluation";
    }
  } else if (newRank < prevRank && proposed === "SAFE" && prevRank >= 2) {
    state = "SAFE";
    shouldNotify = true;
    reason = "Connection recovered";
  } else if (proposed === previousState) {
    state = proposed;
    reason = "Stable";
  } else {
    state = proposed;
  }

  return {
    state,
    shouldNotify,
    reason,
    consecutiveAtRisk,
    consecutiveWatch,
  };
}
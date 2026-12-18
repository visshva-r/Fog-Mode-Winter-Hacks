import type { RiskInput, RiskResult, TravellerProfile } from "./types.js";

function transferMinutes(
  transfer: { baseTransferMinutes: number; worstCaseTransferMinutes: number },
  traveller: TravellerProfile,
  platformKnown: boolean
): number {
  let base = platformKnown
    ? transfer.baseTransferMinutes
    : transfer.worstCaseTransferMinutes;
  if (traveller.heavyLuggage) base += 4;
  if (traveller.elderlyOrKids) base += 6;
  return base;
}

function uncertaintyFromStaleness(reportAgeMinutes: number): number {
  if (reportAgeMinutes <= 5) return 3;
  if (reportAgeMinutes <= 15) return 8;
  if (reportAgeMinutes <= 30) return 15;
  return 25;
}

/**
 * Estimate P(making connection) using delay + staleness windows on both legs.
 * Negative expected buffer => connection unlikely.
 */
export function evaluateConnectionRisk(input: RiskInput): RiskResult {
  const { leg1Status, leg2Status, traveller, transfer, scheduledGapMinutes } =
    input;

  const platformKnown = Boolean(
    leg1Status.platform || leg2Status.platform || input.leg1.platform
  );
  const transferMin = transferMinutes(transfer, traveller, platformKnown);

  const u1 = uncertaintyFromStaleness(leg1Status.reportAgeMinutes);
  const u2 = uncertaintyFromStaleness(leg2Status.reportAgeMinutes);
  const uncertaintyMinutes = u1 + u2;

  const leg1Delay = leg1Status.cancelled ? 999 : leg1Status.delayMinutes;
  const leg2Delay = leg2Status.cancelled ? 999 : leg2Status.delayMinutes;

  const leg1ArrivalActual =
    input.leg1.scheduledArrivalMinutes + leg1Delay;
  const leg2DepartureActual =
    input.leg2.scheduledDepartureMinutes + leg2Delay;

  const leg1ArrivalWindow = {
    earliest: leg1ArrivalActual - u1,
    latest: leg1ArrivalActual + u1,
  };
  const leg2DepartureWindow = {
    earliest: leg2DepartureActual - u2,
    latest: leg2DepartureActual + u2,
  };

  const adjustedBuffer =
    scheduledGapMinutes + leg2Delay - leg1Delay - transferMin;

  const worstBuffer =
    scheduledGapMinutes -
    (leg1ArrivalWindow.latest - input.leg1.scheduledArrivalMinutes) -
    (leg2DepartureWindow.earliest - input.leg2.scheduledDepartureMinutes) -
    transferMin;

  const bestBuffer =
    scheduledGapMinutes -
    (leg1ArrivalWindow.earliest - input.leg1.scheduledArrivalMinutes) -
    (leg2DepartureWindow.latest - input.leg2.scheduledDepartureMinutes) -
    transferMin;

  let connectionProbability: number;
  if (leg1Status.cancelled || leg2Status.cancelled) {
    connectionProbability = 0.02;
  } else if (worstBuffer < -5) {
    connectionProbability = 0.08;
  } else if (bestBuffer > 10) {
    connectionProbability = 0.92;
  } else {
    const mid = (worstBuffer + bestBuffer) / 2;
    const spread = Math.max(8, bestBuffer - worstBuffer);
    const z = mid / spread;
    connectionProbability = 1 / (1 + Math.exp(-z * 2));
    connectionProbability = Math.min(0.98, Math.max(0.02, connectionProbability));
  }

  return {
    connectionProbability,
    expectedBufferMinutes: Math.round(adjustedBuffer * 10) / 10,
    transferMinutesUsed: transferMin,
    uncertaintyMinutes,
    leg1ArrivalWindow,
    leg2DepartureWindow,
  };
}
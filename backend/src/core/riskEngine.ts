import type { RiskInput, RiskResult, TravellerProfile } from "./types.js";

function transferMinutes(
  transfer: { baseTransferMinutes: number; worstCaseTransferMinutes: number },
  traveller: TravellerProfile,
  platformKnown: boolean,
  transferMinutesOverride?: number
): number {
  let base =
    transferMinutesOverride ??
    (platformKnown
      ? transfer.baseTransferMinutes
      : transfer.worstCaseTransferMinutes);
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

function normalizePlatform(platform: string | undefined): string | undefined {
  const normalized = platform
    ?.trim()
    .toUpperCase()
    .replace(/^(?:PLATFORM|PF)[\s-]*/, "")
    .replace(/[\s-]+/g, "");
  return normalized || undefined;
}

/**
 * Calculate transfer-buffer scenarios from reported delays and freshness bounds.
 */
export function evaluateConnectionRisk(input: RiskInput): RiskResult {
  const { leg1Status, leg2Status, traveller, transfer, scheduledGapMinutes } =
    input;

  const arrivalPlatform = normalizePlatform(
    input.leg1.platform || leg1Status.platform
  );
  const departurePlatform = normalizePlatform(
    input.leg2.platform || leg2Status.platform
  );
  const platformsMatch =
    arrivalPlatform !== undefined &&
    departurePlatform !== undefined &&
    arrivalPlatform === departurePlatform;
  const platformKnown = platformsMatch;
  const transferMin = transferMinutes(
    transfer,
    traveller,
    platformKnown,
    input.transferMinutesOverride
  );

  const u1 = uncertaintyFromStaleness(leg1Status.reportAgeMinutes);
  const u2 = uncertaintyFromStaleness(leg2Status.reportAgeMinutes);
  const uncertaintyMinutes = u1 + u2;

  const cancelled = Boolean(leg1Status.cancelled || leg2Status.cancelled);
  const leg1Delay = leg1Status.cancelled
    ? 999
    : Math.max(0, leg1Status.delayMinutes);
  const leg2Delay = leg2Status.cancelled
    ? 999
    : Math.max(0, leg2Status.delayMinutes);

  const leg1ArrivalActual =
    input.leg1.scheduledArrivalMinutes + leg1Delay;
  const leg2DepartureActual =
    input.leg2.scheduledDepartureMinutes + leg2Delay;

  const leg1ArrivalWindow = {
    earliest: leg1ArrivalActual - u1,
    latest: leg1ArrivalActual + u1,
  };
  const leg2DepartureWindow = {
    earliest: Math.max(
      input.leg2.scheduledDepartureMinutes,
      leg2DepartureActual - u2
    ),
    latest: leg2DepartureActual + u2,
  };

  const expectedBufferMinutes = cancelled
    ? -999
    : scheduledGapMinutes + leg2Delay - leg1Delay - transferMin;
  const worstCaseBufferMinutes = cancelled
    ? -999
    : scheduledGapMinutes +
      (leg2DepartureWindow.earliest -
        input.leg2.scheduledDepartureMinutes) -
      (leg1ArrivalWindow.latest - input.leg1.scheduledArrivalMinutes) -
      transferMin;
  const bestCaseBufferMinutes = cancelled
    ? -999
    : scheduledGapMinutes +
      (leg2DepartureWindow.latest -
        input.leg2.scheduledDepartureMinutes) -
      (leg1ArrivalWindow.earliest -
        input.leg1.scheduledArrivalMinutes) -
      transferMin;

  return {
    expectedBufferMinutes: Math.round(expectedBufferMinutes * 10) / 10,
    worstCaseBufferMinutes: Math.round(worstCaseBufferMinutes * 10) / 10,
    bestCaseBufferMinutes: Math.round(bestCaseBufferMinutes * 10) / 10,
    transferMinutesUsed: transferMin,
    uncertaintyMinutes,
    leg1ArrivalWindow,
    leg2DepartureWindow,
  };
}
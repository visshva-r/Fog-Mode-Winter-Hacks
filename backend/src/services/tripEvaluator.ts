import { decideAlert } from "../core/alertPolicy.js";
import { rankAlternatives, defaultScheduledGapMinutes } from "../core/alternatives.js";
import { evaluateConnectionRisk } from "../core/riskEngine.js";
import type {
  ConnectionState,
  LegPlan,
  StationTransferProfile,
  TravellerProfile,
} from "../core/types.js";
import type { TrainStatusProvider } from "../providers/types.js";
import type { TimetableEntry } from "../core/alternatives.js";
import stations from "../../data/stations.json" with { type: "json" };
import timetable from "../../data/timetable.json" with { type: "json" };

export type ProviderKind = "replay" | "live";

export type TripRecord = {
  tripId: string;
  leg1: LegPlan;
  leg2: LegPlan;
  traveller: TravellerProfile;
  journeyDateIso: string;
  state: ConnectionState;
  consecutiveAtRisk: number;
  consecutiveWatch: number;
  lastProbability?: number;
  alerts: { at: string; reason: string }[];
  provider: ProviderKind;
  monitoringActive: boolean;
  telegramChatId?: string;
  switchedLeg2TrainNo?: string;
  replayStartedAtMs?: number;
  createdAt: string;
  updatedAt: string;
};

export type EvaluationResult = {
  risk: ReturnType<typeof evaluateConnectionRisk>;
  alert: ReturnType<typeof decideAlert>;
  alternatives: ReturnType<typeof rankAlternatives>;
  leg1Status: Awaited<ReturnType<TrainStatusProvider["getRunStatus"]>>;
  leg2Status: Awaited<ReturnType<TrainStatusProvider["getRunStatus"]>>;
};

export function getTransferProfile(stationCode: string): StationTransferProfile {
  const row = (stations as StationTransferProfile[]).find(
    (s) => s.code === stationCode
  );
  if (!row) {
    return {
      code: stationCode,
      name: stationCode,
      baseTransferMinutes: 12,
      worstCaseTransferMinutes: 22,
    };
  }
  return row;
}

export async function evaluateTrip(
  trip: TripRecord,
  provider: TrainStatusProvider
): Promise<{ trip: TripRecord; result: EvaluationResult }> {
  const replayAnchor =
    trip.provider === "replay" ? trip.replayStartedAtMs ?? Date.parse(trip.createdAt) : undefined;

  const leg1Status = await provider.getRunStatus(
    trip.leg1.trainNo,
    trip.journeyDateIso,
    replayAnchor
  );
  const leg2Status = await provider.getRunStatus(
    trip.leg2.trainNo,
    trip.journeyDateIso,
    replayAnchor
  );

  const transfer = getTransferProfile(trip.leg1.toStation);
  const scheduledGap = defaultScheduledGapMinutes(trip.leg1, trip.leg2);

  const risk = evaluateConnectionRisk({
    leg1: trip.leg1,
    leg2: trip.leg2,
    leg1Status,
    leg2Status,
    transfer,
    traveller: trip.traveller,
    scheduledGapMinutes: scheduledGap,
  });

  const alert = decideAlert({
    previousState: trip.state,
    consecutiveAtRisk: trip.consecutiveAtRisk,
    consecutiveWatch: trip.consecutiveWatch,
    risk,
    leg1Status,
    leg2Status,
  });

  const earliestDep =
    trip.leg1.scheduledArrivalMinutes + leg1Status.delayMinutes;
  const alternatives = rankAlternatives(
    timetable as TimetableEntry[],
    trip.leg1.toStation,
    trip.leg2.toStation,
    earliestDep,
    leg1Status.delayMinutes,
    risk.transferMinutesUsed
  ).filter((a) => a.trainNo !== trip.leg2.trainNo);

  const updated: TripRecord = {
    ...trip,
    state: alert.state,
    consecutiveAtRisk: alert.consecutiveAtRisk,
    consecutiveWatch: alert.consecutiveWatch,
    lastProbability: risk.connectionProbability,
    alerts: trip.alerts,
  };

  if (alert.shouldNotify) {
    updated.alerts = [
      ...trip.alerts,
      { at: new Date().toISOString(), reason: alert.reason },
    ];
  }

  return {
    trip: updated,
    result: {
      risk,
      alert,
      alternatives,
      leg1Status,
      leg2Status,
    },
  };
}
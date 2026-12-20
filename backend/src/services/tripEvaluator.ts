import { decideAlert } from "../core/alertPolicy.js";
import {
  alignTimetableEntry,
  rankAlternatives,
  defaultScheduledGapMinutes,
} from "../core/alternatives.js";
import { evaluateConnectionRisk } from "../core/riskEngine.js";
import type {
  ConnectionState,
  LegPlan,
  ReplayScenario,
  StationTransferProfile,
  TravellerProfile,
} from "../core/types.js";
import type { TrainStatusProvider } from "../providers/types.js";
import type { TimetableEntry } from "../core/alternatives.js";
import { leg2PlanFromTimetable } from "./leg2FromTimetable.js";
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
  activeAlert?: boolean;
  lastProbability?: number;
  alerts: { at: string; reason: string }[];
  provider: ProviderKind;
  monitoringActive: boolean;
  transferMinutesOverride?: number;
  telegramChatId?: string;
  accessTokenHash: string;
  switchedLeg2TrainNo?: string;
  replayStartedAtMs?: number;
  replaySpeed?: number;
  replayScenario?: ReplayScenario;
  createdAt: string;
  updatedAt: string;
};

export type EvaluationResult = {
  risk: ReturnType<typeof evaluateConnectionRisk>;
  alert: ReturnType<typeof decideAlert>;
  alternatives: ReturnType<typeof rankAlternatives>;
  scheduledGapMinutes: number;
  leg1Status: Awaited<ReturnType<TrainStatusProvider["getRunStatus"]>>;
  leg2Status: Awaited<ReturnType<TrainStatusProvider["getRunStatus"]>>;
};

function serviceDateForDeparture(
  journeyDateIso: string,
  departureMinutes: number
): string {
  const date = new Date(`${journeyDateIso}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + Math.floor(departureMinutes / 1440));
  return date.toISOString().slice(0, 10);
}

export function getTransferProfile(stationCode: string): StationTransferProfile {
  const row = (stations as StationTransferProfile[]).find(
    (s) => s.code === stationCode
  );
  if (!row) {
    throw new Error(`Transfer station ${stationCode} has no transfer profile`);
  }
  return row;
}

export function switchTripLeg2(
  trip: TripRecord,
  trainNo: string
): TripRecord | null {
  const repl = leg2PlanFromTimetable(
    trainNo,
    trip.leg2.fromStation,
    trip.leg2.toStation
  );
  if (!repl) return null;
  const aligned = alignTimetableEntry(
    {
      trainNo: repl.trainNo,
      trainName: repl.trainName ?? "",
      fromStation: repl.fromStation,
      toStation: repl.toStation,
      departureMinutes: repl.scheduledDepartureMinutes,
      arrivalMinutes: repl.scheduledArrivalMinutes,
    },
    trip.leg1.scheduledArrivalMinutes
  );
  if (!aligned) return null;
  repl.scheduledDepartureMinutes = aligned.departureMinutes;
  repl.scheduledArrivalMinutes = aligned.arrivalMinutes;
  return {
    ...trip,
    switchedLeg2TrainNo: trainNo,
    leg2: repl,
    state: "SAFE",
    consecutiveAtRisk: 0,
    consecutiveWatch: 0,
    activeAlert: false,
    alerts: [
      ...trip.alerts,
      {
        at: new Date().toISOString(),
        reason: `Switched Leg 2 to ${repl.trainNo} ${repl.trainName ?? ""}`.trim(),
      },
    ],
  };
}

export async function evaluateTrip(
  trip: TripRecord,
  provider: TrainStatusProvider
): Promise<{ trip: TripRecord; result: EvaluationResult }> {
  const replayAnchor =
    trip.provider === "replay"
      ? trip.replayStartedAtMs ?? Date.parse(trip.createdAt)
      : undefined;

  const leg1Status = await provider.getRunStatus(
    trip.leg1.trainNo,
    serviceDateForDeparture(
      trip.journeyDateIso,
      trip.leg1.scheduledDepartureMinutes
    ),
    replayAnchor,
    trip.replaySpeed,
    trip.replayScenario,
    trip.leg1.trainNo
  );
  const leg2Status = await provider.getRunStatus(
    trip.leg2.trainNo,
    serviceDateForDeparture(
      trip.journeyDateIso,
      trip.leg2.scheduledDepartureMinutes
    ),
    replayAnchor,
    trip.replaySpeed,
    trip.replayScenario,
    trip.leg1.trainNo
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
    transferMinutesOverride: trip.transferMinutesOverride,
  });

  const alert = decideAlert({
    previousState: trip.state,
    consecutiveAtRisk: trip.consecutiveAtRisk,
    consecutiveWatch: trip.consecutiveWatch,
    activeAlert: trip.activeAlert,
    risk,
    leg1Status,
    leg2Status,
  });

  const earliestDep = risk.leg1ArrivalWindow.latest;
  const alternatives = leg1Status.cancelled
    ? []
    : rankAlternatives(
        timetable as TimetableEntry[],
        trip.leg1.toStation,
        trip.leg2.toStation,
        earliestDep,
        risk.transferMinutesUsed
      ).filter((a) => a.trainNo !== trip.leg2.trainNo);

  const updated: TripRecord = {
    ...trip,
    state: alert.state,
    consecutiveAtRisk: alert.consecutiveAtRisk,
    consecutiveWatch: alert.consecutiveWatch,
    activeAlert: alert.activeAlert,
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
      scheduledGapMinutes: scheduledGap,
      leg1Status,
      leg2Status,
    },
  };
}

export async function hasSwitchableAlternative(
  trip: TripRecord,
  trainNo: string,
  provider: TrainStatusProvider
): Promise<boolean> {
  const { result } = await evaluateTrip(trip, provider);
  return result.alternatives.some(
    (alternative) =>
      alternative.trainNo === trainNo &&
      alternative.transferMarginMinutes >= 0
  );
}

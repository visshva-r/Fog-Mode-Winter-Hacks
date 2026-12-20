import { randomUUID } from "node:crypto";
import { formatScheduleTime } from "../core/alternatives.js";
import type { LegPlan, ReplayScenario } from "../core/types.js";
import { REPLAY_SCENARIOS, replayTrainNumbers } from "../providers/replay.js";
import { getProvider } from "../services/providerFactory.js";
import { runEvaluationForTrip } from "../services/runEvaluation.js";
import { railCoreCredentialsReady } from "../services/railcoreCredentials.js";
import { telegramCredentialsReady } from "../services/telegramCredentials.js";
import {
  createTripAccessToken,
  tripAccessTokenMatches,
} from "../services/tripAccess.js";
import {
  evaluateTrip,
  hasSwitchableAlternative,
  getTransferProfile,
  switchTripLeg2,
  type TripRecord,
} from "../services/tripEvaluator.js";
import {
  appendSnapshot,
  getTrip,
  listSnapshots,
  saveTrip,
} from "../store/tripStore.js";
import { json, parseBody } from "./response.js";

type CreateTripBody = {
  leg1: LegPlan;
  leg2: LegPlan;
  traveller?: TripRecord["traveller"];
  journeyDateIso?: string;
  provider?: TripRecord["provider"];
  replaySpeed?: number;
  replayScenario?: ReplayScenario;
  transferMinutesOverride?: number;
};

function isValidLeg(leg: unknown): leg is LegPlan {
  if (!leg || typeof leg !== "object") return false;
  const l = leg as Partial<LegPlan>;
  const departure = l.scheduledDepartureMinutes;
  const arrival = l.scheduledArrivalMinutes;
  return (
    typeof l.trainNo === "string" &&
    l.trainNo.trim().length > 0 &&
    l.trainNo.trim().length <= 16 &&
    typeof l.fromStation === "string" &&
    /^[A-Za-z0-9]{2,8}$/.test(l.fromStation.trim()) &&
    typeof l.toStation === "string" &&
    /^[A-Za-z0-9]{2,8}$/.test(l.toStation.trim()) &&
    l.fromStation.trim().toUpperCase() !== l.toStation.trim().toUpperCase() &&
    typeof departure === "number" &&
    Number.isInteger(departure) &&
    departure >= 0 &&
    departure < 3 * 24 * 60 &&
    typeof arrival === "number" &&
    Number.isInteger(arrival) &&
    arrival > departure &&
    arrival - departure <= 24 * 60
  );
}

function isValidJourneyDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return (
    Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

function isValidTraveller(value: unknown): value is TripRecord["traveller"] {
  if (!value || typeof value !== "object") return false;
  const profile = value as Partial<TripRecord["traveller"]>;
  return (
    typeof profile.heavyLuggage === "boolean" &&
    typeof profile.elderlyOrKids === "boolean"
  );
}

function isValidTransferMinutesOverride(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 180
  );
}

function normalizePath(raw: string): string {
  if (raw === "/api") return "/";
  if (raw.startsWith("/api/")) return raw.slice(4);
  return raw;
}

function bearerToken(
  headers: Record<string, string | undefined> | undefined
): string | undefined {
  if (!headers) return undefined;
  const authorization = Object.entries(headers).find(
    ([name]) => name.toLowerCase() === "authorization"
  )?.[1];
  const match = authorization?.trim().match(/^Bearer ([0-9a-f]{26})$/i);
  return match?.[1];
}

function hasTripAccess(
  trip: TripRecord,
  headers: Record<string, string | undefined> | undefined
): boolean {
  return tripAccessTokenMatches(
    bearerToken(headers),
    trip.accessTokenHash
  );
}

function publicTrip(trip: TripRecord) {
  const {
    accessTokenHash: _accessTokenHash,
    telegramChatId,
    lastProbability: _legacyLastProbability,
    ...publicFields
  } = trip;
  return { ...publicFields, telegramConnected: Boolean(telegramChatId) };
}

function formatEvalPayload(
  updated: TripRecord,
  result: Awaited<ReturnType<typeof evaluateTrip>>["result"]
) {
  return {
    trip: publicTrip(updated),
    bufferMinutes: result.risk.expectedBufferMinutes,
    worstCaseBufferMinutes: result.risk.worstCaseBufferMinutes,
    bestCaseBufferMinutes: result.risk.bestCaseBufferMinutes,
    uncertaintyMinutes: result.risk.uncertaintyMinutes,
    transferMinutes: result.risk.transferMinutesUsed,
    scheduledGapMinutes: result.scheduledGapMinutes,
    leg1ArrivalWindow: result.risk.leg1ArrivalWindow,
    leg2DepartureWindow: result.risk.leg2DepartureWindow,
    alert: result.alert,
    leg1: result.leg1Status,
    leg2: result.leg2Status,
    alternatives: result.alternatives.map((a) => ({
      ...a,
      departure: formatScheduleTime(a.departureMinutes),
    })),
  };
}

export async function handleHttpRequest(
  method: string,
  rawPath: string,
  bodyRaw?: string,
  headers?: Record<string, string | undefined>
): Promise<{ statusCode: number; headers: Record<string, string>; body: string }> {
  if (method === "OPTIONS") {
    return json(200, { ok: true });
  }

  const path = normalizePath(rawPath);

  if (method === "GET" && path === "/health") {
    const liveConfigured = await railCoreCredentialsReady();
    const telegramConfigured = await telegramCredentialsReady();
    return json(200, {
      ok: true,
      service: "fogmode",
      tripAccessTokens: true,
      liveConfigured,
      telegramConfigured,
      telegramStatus: telegramConfigured
        ? "ready"
        : process.env.TELEGRAM_SECRET_ARN
          ? "unavailable"
          : "disabled",
      botUsername: process.env.TELEGRAM_BOT_USERNAME || "fog_mode_bot",
      providerDataValidation: true,
      replayTrainNumbers: replayTrainNumbers(),
      replayScenarios: REPLAY_SCENARIOS,
      region: process.env.AWS_REGION || "ap-south-1",
    });
  }

  if (method === "POST" && path === "/trips") {
    const body = parseBody<CreateTripBody>(bodyRaw);
    if (!body || !isValidLeg(body.leg1) || !isValidLeg(body.leg2)) {
      return json(400, {
        error: "Each leg requires valid stations, train number, and an arrival after its departure (maximum 24-hour duration).",
      });
    }
    if (
      body.leg1.toStation.trim().toUpperCase() !==
      body.leg2.fromStation.trim().toUpperCase()
    ) {
      return json(400, {
        error: "Transfer station mismatch: leg1.toStation must equal leg2.fromStation",
      });
    }
    try {
      getTransferProfile(body.leg1.toStation.trim().toUpperCase());
    } catch {
      return json(400, {
        error: "Transfer station is not supported by the station walking-time data.",
      });
    }
    if (
      body.leg2.scheduledDepartureMinutes <=
        body.leg1.scheduledArrivalMinutes ||
      body.leg2.scheduledDepartureMinutes -
        body.leg1.scheduledArrivalMinutes >
        24 * 60
    ) {
      return json(400, {
        error: "Leg 2 must depart after leg 1 arrives, within 24 hours.",
      });
    }
    if (
      body.journeyDateIso !== undefined &&
      !isValidJourneyDate(body.journeyDateIso)
    ) {
      return json(400, { error: "journeyDateIso must be a valid YYYY-MM-DD date." });
    }
    if (body.traveller !== undefined && !isValidTraveller(body.traveller)) {
      return json(400, {
        error: "traveller must include boolean heavyLuggage and elderlyOrKids fields.",
      });
    }
    if (
      body.transferMinutesOverride !== undefined &&
      !isValidTransferMinutesOverride(body.transferMinutesOverride)
    ) {
      return json(400, {
        error: "transferMinutesOverride must be an integer from 1 to 180 minutes.",
      });
    }
    if (
      body.provider !== undefined &&
      body.provider !== "live" &&
      body.provider !== "replay"
    ) {
      return json(400, { error: "provider must be replay or live." });
    }
    if (
      body.replayScenario !== undefined &&
      !REPLAY_SCENARIOS.includes(body.replayScenario)
    ) {
      return json(400, {
        error: `replayScenario must be one of: ${REPLAY_SCENARIOS.join(", ")}.`,
      });
    }
    if ((body.provider ?? "replay") === "replay") {
      const supportedTrainNumbers = replayTrainNumbers();
      const unsupportedTrainNumbers = [body.leg1.trainNo, body.leg2.trainNo]
        .map((trainNo) => trainNo.trim())
        .filter((trainNo) => !supportedTrainNumbers.includes(trainNo));
      if (unsupportedTrainNumbers.length > 0) {
        return json(400, {
          error: `Fog Replay has no synthetic delay data for: ${unsupportedTrainNumbers.join(", ")}. Choose supported trains or use Live status if available.`,
          code: "REPLAY_TRAIN_UNSUPPORTED",
          supportedTrainNumbers,
        });
      }
    }
    const now = new Date().toISOString();
    const nowMs = Date.now();
    const { accessToken, accessTokenHash } = createTripAccessToken();
    const speed =
      typeof body.replaySpeed === "number" && Number.isFinite(body.replaySpeed)
        ? Math.min(240, Math.max(10, body.replaySpeed))
        : 60;
    const trip: TripRecord = {
      tripId: randomUUID(),
      leg1: {
        ...body.leg1,
        trainNo: body.leg1.trainNo.trim(),
        fromStation: body.leg1.fromStation.trim().toUpperCase(),
        toStation: body.leg1.toStation.trim().toUpperCase(),
      },
      leg2: {
        ...body.leg2,
        trainNo: body.leg2.trainNo.trim(),
        fromStation: body.leg2.fromStation.trim().toUpperCase(),
        toStation: body.leg2.toStation.trim().toUpperCase(),
      },
      traveller: body.traveller ?? { heavyLuggage: false, elderlyOrKids: false },
      transferMinutesOverride: body.transferMinutesOverride,
      journeyDateIso: body.journeyDateIso ?? now.slice(0, 10),
      state: "SAFE",
      consecutiveAtRisk: 0,
      consecutiveWatch: 0,
      activeAlert: false,
      alerts: [],
      provider: body.provider === "live" ? "live" : "replay",
      monitoringActive: true,
      accessTokenHash,
      replayStartedAtMs: nowMs,
      replaySpeed: speed,
      replayScenario:
        (body.provider ?? "replay") === "replay"
          ? body.replayScenario ?? "fog_buildup"
          : undefined,
      createdAt: now,
      updatedAt: now,
    };
    await saveTrip(trip);
    return json(201, {
      trip: publicTrip(trip),
      accessToken,
      botUsername: process.env.TELEGRAM_BOT_USERNAME || "fog_mode_bot",
    });
  }

  const tripMatch = path.match(/^\/trips\/([^/]+)$/);
  if (method === "GET" && tripMatch) {
    const trip = await getTrip(tripMatch[1]);
    if (!trip) return json(404, { error: "not found" });
    if (!hasTripAccess(trip, headers)) {
      return json(401, { error: "A valid trip access token is required." });
    }
    return json(200, { trip: publicTrip(trip) });
  }

  const snapsMatch = path.match(/^\/trips\/([^/]+)\/snapshots$/);
  if (method === "GET" && snapsMatch) {
    const trip = await getTrip(snapsMatch[1]);
    if (!trip) return json(404, { error: "not found" });
    if (!hasTripAccess(trip, headers)) {
      return json(401, { error: "A valid trip access token is required." });
    }
    const snapshots = await listSnapshots(snapsMatch[1]);
    return json(200, { snapshots });
  }

  const stopMatch = path.match(/^\/trips\/([^/]+)\/stop$/);
  if (method === "POST" && stopMatch) {
    const trip = await getTrip(stopMatch[1]);
    if (!trip) return json(404, { error: "not found" });
    if (!hasTripAccess(trip, headers)) {
      return json(401, { error: "A valid trip access token is required." });
    }
    trip.monitoringActive = false;
    await saveTrip(trip);
    return json(200, { trip: publicTrip(trip) });
  }

  const switchMatch = path.match(/^\/trips\/([^/]+)\/switch$/);
  if (method === "POST" && switchMatch) {
    const body = parseBody<{ trainNo?: string }>(bodyRaw);
    const trainNo = body?.trainNo?.trim();
    if (!trainNo) return json(400, { error: "trainNo required" });
    const trip = await getTrip(switchMatch[1]);
    if (!trip) return json(404, { error: "not found" });
    if (!hasTripAccess(trip, headers)) {
      return json(401, { error: "A valid trip access token is required." });
    }
    const switched = switchTripLeg2(trip, trainNo);
    if (!switched) {
      return json(404, {
        error: `Train ${trainNo} not found on ${trip.leg2.fromStation} → ${trip.leg2.toStation}`,
      });
    }
    try {
      const currentProvider = await getProvider(trip.provider);
      if (!(await hasSwitchableAlternative(trip, trainNo, currentProvider))) {
        return json(409, {
          error:
            "This timetable option no longer has enough modeled transfer margin. Re-evaluate the trip before switching.",
          code: "ALTERNATIVE_UNAVAILABLE",
        });
      }
      const { trip: updated, result } = await evaluateTrip(
        switched,
        currentProvider
      );
      await appendSnapshot(updated.tripId, {
        state: updated.state,
        leg1Delay: result.leg1Status.delayMinutes,
        leg2Delay: result.leg2Status.delayMinutes,
        uncertaintyMinutes: result.risk.uncertaintyMinutes,
        bufferMinutes: result.risk.expectedBufferMinutes,
        cancelled: result.leg1Status.cancelled || result.leg2Status.cancelled,
      });
      await saveTrip(updated);
      return json(200, formatEvalPayload(updated, result));
    } catch (err) {
      return json(503, {
        error: (err as Error).message,
        code: "PROVIDER_UNAVAILABLE",
      });
    }
  }

  const evalMatch = path.match(/^\/trips\/([^/]+)\/evaluate$/);
  if (method === "POST" && evalMatch) {
    const trip = await getTrip(evalMatch[1]);
    if (!trip) return json(404, { error: "not found" });
    if (!hasTripAccess(trip, headers)) {
      return json(401, { error: "A valid trip access token is required." });
    }
    try {
      const { trip: updated, result } = await runEvaluationForTrip(trip);
      return json(200, formatEvalPayload(updated, result));
    } catch (err) {
      return json(503, {
        error: (err as Error).message,
        code: "PROVIDER_UNAVAILABLE",
      });
    }
  }

  if (method === "POST" && path === "/replay/reset") {
    const body = parseBody<{ tripId?: string }>(bodyRaw);
    if (!body?.tripId) {
      return json(400, { error: "tripId required (per-trip replay clock)" });
    }
    const trip = await getTrip(body.tripId);
    if (!trip) return json(404, { error: "not found" });
    if (!hasTripAccess(trip, headers)) {
      return json(401, { error: "A valid trip access token is required." });
    }
    trip.replayStartedAtMs = Date.now();
    trip.state = "SAFE";
    trip.consecutiveAtRisk = 0;
    trip.consecutiveWatch = 0;
    trip.activeAlert = false;
    await saveTrip(trip);
    return json(200, { reset: true, tripId: trip.tripId });
  }

  return json(404, { error: "not found" });
}

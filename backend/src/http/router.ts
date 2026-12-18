import { randomUUID } from "node:crypto";
import { formatMinutesToClock } from "../core/alternatives.js";
import { runEvaluationForTrip } from "../services/runEvaluation.js";
import type { TripRecord } from "../services/tripEvaluator.js";
import { getTrip, saveTrip } from "../store/tripStore.js";
import { json, parseBody } from "./response.js";

type CreateTripBody = {
  leg1: TripRecord["leg1"];
  leg2: TripRecord["leg2"];
  traveller?: TripRecord["traveller"];
  journeyDateIso?: string;
  provider?: TripRecord["provider"];
  telegramChatId?: string;
};

export async function handleHttpRequest(
  method: string,
  path: string,
  bodyRaw?: string
): Promise<{ statusCode: number; headers: Record<string, string>; body: string }> {
  if (method === "OPTIONS") {
    return json(200, { ok: true });
  }

  if (method === "GET" && path === "/health") {
    return json(200, { ok: true, service: "fogmode" });
  }

  if (method === "POST" && path === "/trips") {
    const body = parseBody<CreateTripBody>(bodyRaw);
    if (!body?.leg1 || !body?.leg2) {
      return json(400, { error: "leg1 and leg2 required" });
    }
    const now = new Date().toISOString();
    const nowMs = Date.now();
    const trip: TripRecord = {
      tripId: randomUUID(),
      leg1: body.leg1,
      leg2: body.leg2,
      traveller: body.traveller ?? { heavyLuggage: false, elderlyOrKids: false },
      journeyDateIso: body.journeyDateIso ?? now.slice(0, 10),
      state: "SAFE",
      consecutiveAtRisk: 0,
      consecutiveWatch: 0,
      alerts: [],
      provider: body.provider ?? "replay",
      monitoringActive: true,
      telegramChatId: body.telegramChatId,
      replayStartedAtMs: nowMs,
      createdAt: now,
      updatedAt: now,
    };
    await saveTrip(trip);
    return json(201, { trip });
  }

  const tripMatch = path.match(/^\/trips\/([^/]+)$/);
  if (method === "GET" && tripMatch) {
    const trip = await getTrip(tripMatch[1]);
    if (!trip) return json(404, { error: "not found" });
    return json(200, { trip });
  }

  const stopMatch = path.match(/^\/trips\/([^/]+)\/stop$/);
  if (method === "POST" && stopMatch) {
    const trip = await getTrip(stopMatch[1]);
    if (!trip) return json(404, { error: "not found" });
    trip.monitoringActive = false;
    await saveTrip(trip);
    return json(200, { trip });
  }

  const evalMatch = path.match(/^\/trips\/([^/]+)\/evaluate$/);
  if (method === "POST" && evalMatch) {
    const trip = await getTrip(evalMatch[1]);
    if (!trip) return json(404, { error: "not found" });
    const { trip: updated, result } = await runEvaluationForTrip(trip);
    return json(200, {
      trip: updated,
      probability: Math.round(result.risk.connectionProbability * 100),
      bufferMinutes: result.risk.expectedBufferMinutes,
      uncertaintyMinutes: result.risk.uncertaintyMinutes,
      transferMinutes: result.risk.transferMinutesUsed,
      alert: result.alert,
      leg1: result.leg1Status,
      leg2: result.leg2Status,
      alternatives: result.alternatives.map((a) => ({
        ...a,
        departure: formatMinutesToClock(a.departureMinutes),
      })),
    });
  }

  if (method === "POST" && path === "/replay/reset") {
    const body = parseBody<{ tripId?: string }>(bodyRaw);
    if (!body?.tripId) {
      return json(400, { error: "tripId required (per-trip replay clock)" });
    }
    const trip = await getTrip(body.tripId);
    if (!trip) return json(404, { error: "not found" });
    trip.replayStartedAtMs = Date.now();
    await saveTrip(trip);
    return json(200, { reset: true, tripId: trip.tripId });
  }

  return json(404, { error: "not found" });
}
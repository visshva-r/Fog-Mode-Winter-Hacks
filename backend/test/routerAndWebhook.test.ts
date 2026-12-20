import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { handler as tgHandler } from "../src/handlers/telegramWebhook.js";
import { handleHttpRequest } from "../src/http/router.js";
import { sendTelegramAlert } from "../src/services/notify.js";

const sampleTripPayload = {
  leg1: {
    trainNo: "12303",
    fromStation: "LKO",
    toStation: "NDLS",
    scheduledDepartureMinutes: 360,
    scheduledArrivalMinutes: 780,
  },
  leg2: {
    trainNo: "12005",
    fromStation: "NDLS",
    toStation: "CDG",
    scheduledDepartureMinutes: 870,
    scheduledArrivalMinutes: 990,
  },
  provider: "replay",
  replaySpeed: 60,
};

function tripHeaders(accessToken: string): Record<string, string> {
  return { authorization: `Bearer ${accessToken}` };
}

function makeTgEvent(
  body: unknown,
  headers: Record<string, string> = {},
  queryStringParameters?: Record<string, string>
): APIGatewayProxyEventV2 {
  return {
    version: "2.0",
    routeKey: "POST /telegram/webhook",
    rawPath: "/telegram/webhook",
    rawQueryString: "",
    queryStringParameters,
    headers,
    requestContext: {} as APIGatewayProxyEventV2["requestContext"],
    body: JSON.stringify(body),
    isBase64Encoded: false,
  };
}

describe("HTTP router & Telegram webhook integration", () => {
  const prevEnv = { ...process.env };

  it("allows bearer-token headers in browser CORS preflight", async () => {
    const response = await handleHttpRequest("OPTIONS", "/trips/test");

    expect(response.statusCode).toBe(200);
    expect(response.headers["Access-Control-Allow-Headers"]).toContain(
      "Authorization"
    );
  });

  beforeEach(() => {
    process.env.FOGMODE_STORE = "memory";
    delete process.env.AWS_LAMBDA_FUNCTION_NAME;
    delete process.env.RAILCORE_API_KEY;
    delete process.env.TELEGRAM_WEBHOOK_SECRET;
    process.env.TELEGRAM_BOT_TOKEN = "test-bot-token";
    process.env.TELEGRAM_BOT_USERNAME = "fog_mode_test_bot";
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.env = { ...prevEnv };
  });

  it("returns health metadata and rejects invalid POST /trips", async () => {
    const healthRes = await handleHttpRequest("GET", "/health");
    expect(healthRes.statusCode).toBe(200);
    const health = JSON.parse(healthRes.body);
    expect(health.ok).toBe(true);
    expect(health.tripAccessTokens).toBe(true);
    expect(health.liveConfigured).toBe(false);
    expect(health.telegramConfigured).toBe(false);
    expect(health.botUsername).toBe("fog_mode_test_bot");
    expect(health.providerDataValidation).toBe(true);
    expect(health.replayTrainNumbers).toContain("12303");
    expect(health.replayScenarios).toEqual([
      "fog_buildup",
      "recovery",
      "cancellation",
    ]);
    expect(health.region).toBeTruthy();

    const emptyRes = await handleHttpRequest("POST", "/api/trips", "{}");
    expect(emptyRes.statusCode).toBe(400);

    const mismatchRes = await handleHttpRequest(
      "POST",
      "/trips",
      JSON.stringify({
        ...sampleTripPayload,
        leg2: { ...sampleTripPayload.leg2, fromStation: "JP" },
      })
    );
    expect(mismatchRes.statusCode).toBe(400);

    const invalidSchedule = await handleHttpRequest(
      "POST",
      "/trips",
      JSON.stringify({
        ...sampleTripPayload,
        leg1: {
          ...sampleTripPayload.leg1,
          scheduledArrivalMinutes: sampleTripPayload.leg1.scheduledDepartureMinutes,
        },
      })
    );
    expect(invalidSchedule.statusCode).toBe(400);

    const unknownTransfer = await handleHttpRequest(
      "POST",
      "/trips",
      JSON.stringify({
        ...sampleTripPayload,
        leg1: { ...sampleTripPayload.leg1, toStation: "ZZZ" },
        leg2: { ...sampleTripPayload.leg2, fromStation: "ZZZ" },
      })
    );
    expect(unknownTransfer.statusCode).toBe(400);

    const invalidProvider = await handleHttpRequest(
      "POST",
      "/trips",
      JSON.stringify({ ...sampleTripPayload, provider: "unknown" })
    );
    expect(invalidProvider.statusCode).toBe(400);

    const unsupportedReplayTrain = await handleHttpRequest(
      "POST",
      "/trips",
      JSON.stringify({
        ...sampleTripPayload,
        leg1: { ...sampleTripPayload.leg1, trainNo: "99999" },
      })
    );
    expect(unsupportedReplayTrain.statusCode).toBe(400);
    expect(JSON.parse(unsupportedReplayTrain.body).code).toBe(
      "REPLAY_TRAIN_UNSUPPORTED"
    );

    for (const transferMinutesOverride of [0, 181, 14.5, "20"]) {
      const invalidTransfer = await handleHttpRequest(
        "POST",
        "/trips",
        JSON.stringify({ ...sampleTripPayload, transferMinutesOverride })
      );
      expect(invalidTransfer.statusCode).toBe(400);
    }

    const invalidScenario = await handleHttpRequest(
      "POST",
      "/trips",
      JSON.stringify({ ...sampleTripPayload, replayScenario: "bogus" })
    );
    expect(invalidScenario.statusCode).toBe(400);
  });

  it("evaluates cancellation replay scenario to immediate MISSED with empty backups", async () => {
    const createRes = await handleHttpRequest(
      "POST",
      "/trips",
      JSON.stringify({ ...sampleTripPayload, replayScenario: "cancellation" })
    );
    expect(createRes.statusCode).toBe(201);
    const { trip, accessToken } = JSON.parse(createRes.body);
    expect(trip.replayScenario).toBe("cancellation");

    const { getTrip, saveTrip } = await import("../src/store/tripStore.js");
    const stored = await getTrip(trip.tripId);
    expect(stored).toBeDefined();
    stored!.replayStartedAtMs = Date.now() - 20_000;
    await saveTrip(stored!);

    const evalRes = await handleHttpRequest(
      "POST",
      `/trips/${trip.tripId}/evaluate`,
      undefined,
      tripHeaders(accessToken)
    );
    expect(evalRes.statusCode).toBe(200);
    const evaluated = JSON.parse(evalRes.body);
    expect(evaluated.trip.state).toBe("MISSED");
    expect(evaluated.leg1.cancelled).toBe(true);
    expect(evaluated.bufferMinutes).toBe(-999);
    expect(evaluated.alternatives).toEqual([]);
    const snapshotsRes = await handleHttpRequest(
      "GET",
      `/trips/${trip.tripId}/snapshots`,
      undefined,
      tripHeaders(accessToken)
    );
    const { snapshots } = JSON.parse(snapshotsRes.body);
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0].cancelled).toBe(true);
  });

  it("creates trip, records snapshots, switches leg2 cleanly, and stops monitoring", async () => {
    const createRes = await handleHttpRequest(
      "POST",
      "/trips",
      JSON.stringify(sampleTripPayload)
    );
    expect(createRes.statusCode).toBe(201);
    const { trip, accessToken } = JSON.parse(createRes.body);
    expect(trip.tripId).toBeTruthy();
    expect(accessToken).toMatch(/^[0-9a-f]{26}$/i);
    expect(trip.accessTokenHash).toBeUndefined();
    expect(trip.telegramChatId).toBeUndefined();

    const overrideCreateRes = await handleHttpRequest(
      "POST",
      "/trips",
      JSON.stringify({ ...sampleTripPayload, transferMinutesOverride: 32 })
    );
    expect(overrideCreateRes.statusCode).toBe(201);
    expect(JSON.parse(overrideCreateRes.body).trip.transferMinutesOverride).toBe(
      32
    );

    const unauthenticatedRes = await handleHttpRequest(
      "GET",
      `/trips/${trip.tripId}`
    );
    expect(unauthenticatedRes.statusCode).toBe(401);
    const invalidAccessToken =
      accessToken === "0".repeat(26) ? "1".repeat(26) : "0".repeat(26);
    const invalidTokenRes = await handleHttpRequest(
      "GET",
      `/trips/${trip.tripId}`,
      undefined,
      tripHeaders(invalidAccessToken)
    );
    expect(invalidTokenRes.statusCode).toBe(401);
    const unauthenticatedOperations = await Promise.all([
      handleHttpRequest(
        "GET",
        `/trips/${trip.tripId}/snapshots`
      ),
      handleHttpRequest(
        "POST",
        `/trips/${trip.tripId}/evaluate`
      ),
      handleHttpRequest(
        "POST",
        `/trips/${trip.tripId}/switch`,
        JSON.stringify({ trainNo: "12045" })
      ),
      handleHttpRequest("POST", `/trips/${trip.tripId}/stop`),
      handleHttpRequest(
        "POST",
        "/replay/reset",
        JSON.stringify({ tripId: trip.tripId })
      ),
    ]);
    expect(unauthenticatedOperations.map((response) => response.statusCode)).toEqual(
      [401, 401, 401, 401, 401]
    );

    const evalRes = await handleHttpRequest(
      "POST",
      `/trips/${trip.tripId}/evaluate`,
      undefined,
      tripHeaders(accessToken)
    );
    expect(evalRes.statusCode).toBe(200);
    const evaluated = JSON.parse(evalRes.body);
    expect(evaluated.leg1ArrivalWindow).toBeDefined();
    expect(evaluated.leg2DepartureWindow).toBeDefined();
    expect(evaluated.uncertaintyMinutes).toBeGreaterThanOrEqual(0);
    expect(evaluated.worstCaseBufferMinutes).toBeLessThanOrEqual(
      evaluated.bestCaseBufferMinutes
    );
    expect(evaluated.probability).toBeUndefined();
    expect(evaluated.alternatives.every((a: { trainNo: string }) => a.trainNo !== "12005")).toBe(true);

    const snapsRes = await handleHttpRequest(
      "GET",
      `/trips/${trip.tripId}/snapshots`,
      undefined,
      tripHeaders(accessToken)
    );
    expect(snapsRes.statusCode).toBe(200);
    const { snapshots } = JSON.parse(snapsRes.body);
    expect(snapshots.length).toBe(1);

    const badSwitch = await handleHttpRequest(
      "POST",
      `/trips/${trip.tripId}/switch`,
      JSON.stringify({ trainNo: "99999" }),
      tripHeaders(accessToken)
    );
    expect(badSwitch.statusCode).toBe(404);

    const switchRes = await handleHttpRequest(
      "POST",
      `/trips/${trip.tripId}/switch`,
      JSON.stringify({ trainNo: "12045" }),
      tripHeaders(accessToken)
    );
    expect(switchRes.statusCode).toBe(200);
    const switched = JSON.parse(switchRes.body);
    expect(switched.trip.leg2.trainNo).toBe("12045");
    expect(switched.trip.leg2.scheduledDepartureMinutes).toBe(19 * 60 + 15);
    expect(switched.bufferMinutes).toBeGreaterThan(0);
    expect(switched.worstCaseBufferMinutes).toBeLessThanOrEqual(
      switched.bestCaseBufferMinutes
    );

    const snapsAfterSwitchRes = await handleHttpRequest(
      "GET",
      `/trips/${trip.tripId}/snapshots`,
      undefined,
      tripHeaders(accessToken)
    );
    expect(snapsAfterSwitchRes.statusCode).toBe(200);
    const snapsAfterSwitch = JSON.parse(snapsAfterSwitchRes.body).snapshots;
    expect(snapsAfterSwitch.length).toBe(2);
    expect(snapsAfterSwitch[1].bufferMinutes).toBe(switched.bufferMinutes);
    expect(snapsAfterSwitch[1].probability).toBeUndefined();

    const stopRes = await handleHttpRequest(
      "POST",
      `/trips/${trip.tripId}/stop`,
      undefined,
      tripHeaders(accessToken)
    );
    expect(stopRes.statusCode).toBe(200);
    const stoppedTrip = JSON.parse(stopRes.body).trip;
    expect(stoppedTrip.monitoringActive).toBe(false);
    expect(stoppedTrip.accessTokenHash).toBeUndefined();
    expect(stoppedTrip.telegramChatId).toBeUndefined();
  });

  it("returns 503 PROVIDER_UNAVAILABLE when live mode has no RailCore credentials", async () => {
    const createRes = await handleHttpRequest(
      "POST",
      "/trips",
      JSON.stringify({ ...sampleTripPayload, provider: "live" })
    );
    expect(createRes.statusCode).toBe(201);
    const { trip, accessToken } = JSON.parse(createRes.body);

    const evalRes = await handleHttpRequest(
      "POST",
      `/trips/${trip.tripId}/evaluate`,
      undefined,
      tripHeaders(accessToken)
    );
    expect(evalRes.statusCode).toBe(503);
    expect(JSON.parse(evalRes.body).code).toBe("PROVIDER_UNAVAILABLE");
  });

  it("rejects a backup switch when its current modeled transfer margin is negative", async () => {
    const createRes = await handleHttpRequest(
      "POST",
      "/trips",
      JSON.stringify({ ...sampleTripPayload, transferMinutesOverride: 180 })
    );
    const { trip, accessToken } = JSON.parse(createRes.body);

    const switchRes = await handleHttpRequest(
      "POST",
      `/trips/${trip.tripId}/switch`,
      JSON.stringify({ trainNo: "12057" }),
      tripHeaders(accessToken)
    );
    expect(switchRes.statusCode).toBe(409);
    expect(JSON.parse(switchRes.body).code).toBe("ALTERNATIVE_UNAVAILABLE");

    const tripRes = await handleHttpRequest(
      "GET",
      `/trips/${trip.tripId}`,
      undefined,
      tripHeaders(accessToken)
    );
    expect(JSON.parse(tripRes.body).trip.leg2.trainNo).toBe("12005");
  });

  it("rejects stale Telegram switch callbacks when the margin is now negative", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200 })
    );
    vi.stubGlobal("fetch", fetchMock);
    process.env.TELEGRAM_WEBHOOK_SECRET = "super-secret";

    const createRes = await handleHttpRequest(
      "POST",
      "/trips",
      JSON.stringify({ ...sampleTripPayload, transferMinutesOverride: 180 })
    );
    const { trip, accessToken } = JSON.parse(createRes.body);
    const telegramPayload = `${trip.tripId}_${accessToken}`;
    await tgHandler(
      makeTgEvent(
        {
          message: {
            chat: { id: 12345 },
            text: `/start ${telegramPayload}`,
          },
        },
        { "x-telegram-bot-api-secret-token": "super-secret" }
      )
    );

    await tgHandler(
      makeTgEvent(
        {
          callback_query: {
            id: "stale-callback",
            message: { chat: { id: 12345 } },
            data: `sw:${trip.tripId}:12057`,
          },
        },
        { "x-telegram-bot-api-secret-token": "super-secret" }
      )
    );

    const tripRes = await handleHttpRequest(
      "GET",
      `/trips/${trip.tripId}`,
      undefined,
      tripHeaders(accessToken)
    );
    expect(JSON.parse(tripRes.body).trip.leg2.trainNo).toBe("12005");
  });

  it("only sends Telegram switch buttons for nonnegative transfer margins", async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(JSON.stringify({ ok: true }), { status: 200 })
    );
    vi.stubGlobal("fetch", fetchMock);
    process.env.TELEGRAM_WEBHOOK_SECRET = "super-secret";

    await sendTelegramAlert("12345", "trip-id", "Connection alert", [
      {
        trainNo: "12057",
        trainName: "Too tight",
        departureMinutes: 875,
        arrivalAtDestinationMinutes: 1127,
        transferMarginMinutes: -5,
      },
      {
        trainNo: "12045",
        trainName: "Viable",
        departureMinutes: 1155,
        arrivalAtDestinationMinutes: 1355,
        transferMarginMinutes: 10,
      },
    ]);

    const requestBody = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(
      requestBody.reply_markup.inline_keyboard.map((row: unknown[]) => row[0].text)
    ).toEqual(["Switch to 12045 (+10 min)"]);
  });

  it("requires a trip capability for Telegram linking and protects trip API routes", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200 })
    );
    vi.stubGlobal("fetch", fetchMock);

    process.env.TELEGRAM_WEBHOOK_SECRET = "super-secret";

    const createRes = await handleHttpRequest(
      "POST",
      "/trips",
      JSON.stringify(sampleTripPayload)
    );
    const { trip, accessToken } = JSON.parse(createRes.body);
    const telegramPayload = `${trip.tripId}_${accessToken}`;
    expect(telegramPayload.length).toBeLessThanOrEqual(64);

    const queryOnlySecret = await tgHandler(
      makeTgEvent(
        { message: { chat: { id: 12345 }, text: `/start@fog_mode_test_bot ${telegramPayload}` } },
        {},
        { secret: "super-secret" }
      )
    );
    expect((queryOnlySecret as { statusCode: number }).statusCode).toBe(403);

    const forbiddenRes = await tgHandler(
      makeTgEvent({ message: { chat: { id: 12345 }, text: `/start ${telegramPayload}` } })
    );
    expect((forbiddenRes as { statusCode: number }).statusCode).toBe(403);

    await tgHandler(
      makeTgEvent(
        { message: { chat: { id: 12345 }, text: `/start ${trip.tripId}` } },
        { "x-telegram-bot-api-secret-token": "super-secret" }
      )
    );
    const unlinkedRes = await handleHttpRequest(
      "GET",
      `/trips/${trip.tripId}`,
      undefined,
      tripHeaders(accessToken)
    );
    expect(JSON.parse(unlinkedRes.body).trip.telegramConnected).toBe(false);

    const startRes = await tgHandler(
      makeTgEvent(
        { message: { chat: { id: 12345 }, text: `/start ${telegramPayload}` } },
        { "x-telegram-bot-api-secret-token": "super-secret" }
      )
    );
    expect((startRes as { statusCode: number }).statusCode).toBe(200);
    expect(JSON.parse((startRes as { body: string }).body).linkedTripId).toBe(
      trip.tripId
    );

    const rogueSwitch = await tgHandler(
      makeTgEvent(
        {
          callback_query: {
            id: "cb1",
            message: { chat: { id: 99999 } },
            data: `sw:${trip.tripId}:12045`,
          },
        },
        { "x-telegram-bot-api-secret-token": "super-secret" }
      )
    );
    expect((rogueSwitch as { statusCode: number }).statusCode).toBe(200);
    const unchangedRes = await handleHttpRequest(
      "GET",
      `/trips/${trip.tripId}`,
      undefined,
      tripHeaders(accessToken)
    );
    expect(JSON.parse(unchangedRes.body).trip.leg2.trainNo).toBe("12005");

    await tgHandler(
      makeTgEvent(
        {
          callback_query: {
            id: "cb2",
            message: { chat: { id: 12345 } },
            data: `sw:${trip.tripId}:12045`,
          },
        },
        { "x-telegram-bot-api-secret-token": "super-secret" }
      )
    );
    const updatedRes = await handleHttpRequest(
      "GET",
      `/trips/${trip.tripId}`,
      undefined,
      tripHeaders(accessToken)
    );
    expect(JSON.parse(updatedRes.body).trip.leg2.trainNo).toBe("12045");
    expect(JSON.parse(updatedRes.body).trip.telegramConnected).toBe(true);
    expect(JSON.parse(updatedRes.body).trip.telegramChatId).toBeUndefined();
    const telegramSwitchSnapshots = await handleHttpRequest(
      "GET",
      `/trips/${trip.tripId}/snapshots`,
      undefined,
      tripHeaders(accessToken)
    );
    expect(
      JSON.parse(telegramSwitchSnapshots.body).snapshots.length
    ).toBe(1);

    const secondChatStart = await tgHandler(
      makeTgEvent(
        { message: { chat: { id: 77777 }, text: `/start ${trip.tripId}` } },
        { "x-telegram-bot-api-secret-token": "super-secret" }
      )
    );
    expect((secondChatStart as { statusCode: number }).statusCode).toBe(200);
    const stillBound = await handleHttpRequest(
      "GET",
      `/trips/${trip.tripId}`,
      undefined,
      tripHeaders(accessToken)
    );
    expect(JSON.parse(stillBound.body).trip.telegramConnected).toBe(true);
  });

  it("fails closed when Telegram credentials are absent", async () => {
    delete process.env.TELEGRAM_BOT_TOKEN;
    delete process.env.TELEGRAM_WEBHOOK_SECRET;
    const response = await tgHandler(
      makeTgEvent({ message: { chat: { id: 12345 }, text: "/start" } })
    );
    expect((response as { statusCode: number }).statusCode).toBe(503);
  });
});

import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyResultV2,
} from "aws-lambda";
import { timingSafeEqual } from "node:crypto";
import { json, parseBody } from "../http/response.js";
import { getProvider } from "../services/providerFactory.js";
import {
  getTelegramCredentials,
  type TelegramCredentials,
} from "../services/telegramCredentials.js";
import { tripAccessTokenMatches } from "../services/tripAccess.js";
import {
  evaluateTrip,
  hasSwitchableAlternative,
  switchTripLeg2,
} from "../services/tripEvaluator.js";
import { appendSnapshot, getTrip, saveTrip } from "../store/tripStore.js";

type TelegramUpdate = {
  message?: { chat: { id: number }; text?: string };
  callback_query?: {
    id: string;
    message?: { chat: { id: number } };
    data?: string;
  };
};

async function telegramApi(
  token: string,
  method: string,
  body: object
): Promise<void> {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => res.statusText);
    console.error(`Telegram ${method} failed (${res.status}): ${errText}`);
  }
}

function parseSwitchCallback(
  data: string
): { tripId: string; trainNo: string } | null {
  if (!data.startsWith("sw:")) return null;
  const rest = data.slice(3);
  const sep = rest.indexOf(":");
  if (sep === -1) return { tripId: "", trainNo: rest };
  return { tripId: rest.slice(0, sep), trainNo: rest.slice(sep + 1) };
}

function headerSecret(
  headers: Record<string, string | undefined> | undefined
): string | undefined {
  if (!headers) return undefined;
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === "x-telegram-bot-api-secret-token") return v;
  }
  return undefined;
}

function secretsMatch(provided: string | undefined, expected: string): boolean {
  if (!provided) return false;
  const providedBytes = Buffer.from(provided);
  const expectedBytes = Buffer.from(expected);
  return (
    providedBytes.length === expectedBytes.length &&
    timingSafeEqual(providedBytes, expectedBytes)
  );
}

function parseStartPayload(
  payload: string
): { tripId: string; accessToken: string } | null {
  const separator = payload.lastIndexOf("_");
  if (separator <= 0) return null;
  const tripId = payload.slice(0, separator);
  const accessToken = payload.slice(separator + 1);
  if (!/^[0-9a-f]{26}$/i.test(accessToken)) return null;
  return { tripId, accessToken };
}

export async function handler(
  event: APIGatewayProxyEventV2
): Promise<APIGatewayProxyResultV2> {
  let credentials: TelegramCredentials;
  try {
    credentials = await getTelegramCredentials();
  } catch {
    return json(503, { error: "Telegram integration is not configured" });
  }
  if (!secretsMatch(headerSecret(event.headers), credentials.webhookSecret)) {
    return json(403, { error: "forbidden" });
  }

  const update = parseBody<TelegramUpdate>(event.body);
  if (!update) return json(400, { error: "bad body" });

  const chatId =
    update.callback_query?.message?.chat.id ?? update.message?.chat.id;
  const data = update.callback_query?.data;

  if (chatId && data) {
    const parsed = parseSwitchCallback(data);
    if (parsed) {
      let callbackText = "This train switch could not be authorized.";
      const tripId = parsed.tripId;
      if (tripId) {
        const trip = await getTrip(tripId);
        if (
          trip &&
          trip.telegramChatId &&
          String(chatId) === String(trip.telegramChatId)
        ) {
          const switched = switchTripLeg2(trip, parsed.trainNo);
          if (switched) {
            try {
              const provider = await getProvider(trip.provider);
              if (
                await hasSwitchableAlternative(trip, parsed.trainNo, provider)
              ) {
                const { trip: evaluated, result } = await evaluateTrip(
                  switched,
                  provider
                );
                await appendSnapshot(evaluated.tripId, {
                  state: evaluated.state,
                  leg1Delay: result.leg1Status.delayMinutes,
                  leg2Delay: result.leg2Status.delayMinutes,
                  uncertaintyMinutes: result.risk.uncertaintyMinutes,
                  bufferMinutes: result.risk.expectedBufferMinutes,
                  cancelled:
                    result.leg1Status.cancelled || result.leg2Status.cancelled,
                });
                await saveTrip(evaluated);
                const margin = Math.round(result.risk.expectedBufferMinutes);
                callbackText = `Switched to ${parsed.trainNo} — ${evaluated.state}, ${margin > 0 ? "+" : ""}${margin} min buffer`;
              } else {
                callbackText =
                  "This option no longer has enough modeled transfer margin. No switch was made.";
              }
            } catch (error) {
              console.error(
                "Telegram switch validation failed:",
                error instanceof Error ? error.message : "unknown error"
              );
              callbackText =
                "Could not verify the current transfer margin. No switch was made.";
            }
          }
        }
      }
      if (update.callback_query?.id) {
        await telegramApi(credentials.botToken, "answerCallbackQuery", {
          callback_query_id: update.callback_query.id,
          text: callbackText,
        });
      }
    }
  }

  const text = update.message?.text?.trim() ?? "";
  const startCommand = text.match(/^\/start(?:@\w+)?(?:\s+(.+))?$/i);
  if (chatId && startCommand) {
    const payload = startCommand[1]?.trim() ?? "";
    if (payload) {
      const startPayload = parseStartPayload(payload);
      const trip = startPayload
        ? await getTrip(startPayload.tripId)
        : null;
      if (
        trip &&
        startPayload &&
        tripAccessTokenMatches(startPayload.accessToken, trip.accessTokenHash)
      ) {
        const existingChatId = trip.telegramChatId;
        if (!existingChatId || existingChatId === String(chatId)) {
          trip.telegramChatId = String(chatId);
          await saveTrip(trip);
          await telegramApi(credentials.botToken, "sendMessage", {
            chat_id: chatId,
            text: `Fog Mode linked to trip *${trip.leg1.fromStation} → ${trip.leg1.toStation} → ${trip.leg2.toStation}*.\n\nAlerts for this connection will arrive here.`,
            parse_mode: "Markdown",
          });
          return json(200, { ok: true, linkedTripId: trip.tripId });
        }
        await telegramApi(credentials.botToken, "sendMessage", {
          chat_id: chatId,
          text: "This trip is already linked to another Telegram chat.",
        });
        return json(200, { ok: true });
      }
    }
    await telegramApi(credentials.botToken, "sendMessage", {
      chat_id: chatId,
      text: "To connect alerts, start monitoring a trip in Fog Mode and use its private Telegram link.",
      parse_mode: "Markdown",
    });
  }

  return json(200, { ok: true });
}

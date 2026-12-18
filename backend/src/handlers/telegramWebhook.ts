import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyResultV2,
} from "aws-lambda";
import { json, parseBody } from "../http/response.js";
import { leg2PlanFromTimetable } from "../services/leg2FromTimetable.js";
import { getTrip, saveTrip } from "../store/tripStore.js";

type TelegramUpdate = {
  message?: { chat: { id: number }; text?: string };
  callback_query?: {
    id: string;
    message?: { chat: { id: number } };
    data?: string;
  };
};

async function telegramApi(token: string, method: string, body: object): Promise<void> {
  await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function parseSwitchCallback(data: string): { tripId: string; trainNo: string } | null {
  if (!data.startsWith("sw:")) return null;
  const rest = data.slice(3);
  const sep = rest.indexOf(":");
  if (sep === -1) return { tripId: "", trainNo: rest };
  return { tripId: rest.slice(0, sep), trainNo: rest.slice(sep + 1) };
}

export async function handler(
  event: APIGatewayProxyEventV2
): Promise<APIGatewayProxyResultV2> {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (secret && event.queryStringParameters?.secret !== secret) {
    return json(403, { error: "forbidden" });
  }

  const update = parseBody<TelegramUpdate>(event.body);
  if (!update) return json(400, { error: "bad body" });

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId =
    update.callback_query?.message?.chat.id ?? update.message?.chat.id;
  const data = update.callback_query?.data;

  if (chatId && data) {
    const parsed = parseSwitchCallback(data);
    if (parsed) {
      const tripId =
        parsed.tripId || event.queryStringParameters?.tripId || "";
      if (tripId) {
        const trip = await getTrip(tripId);
        if (
          trip &&
          (!trip.telegramChatId ||
            String(chatId) === String(trip.telegramChatId))
        ) {
          trip.switchedLeg2TrainNo = parsed.trainNo;
          const repl = leg2PlanFromTimetable(
            parsed.trainNo,
            trip.leg2.fromStation,
            trip.leg2.toStation
          );
          trip.leg2 = repl ?? { ...trip.leg2, trainNo: parsed.trainNo };
          trip.state = "WATCH";
          trip.consecutiveAtRisk = 0;
          trip.consecutiveWatch = 0;
          await saveTrip(trip);
        }
      }
      if (token && update.callback_query?.id) {
        await telegramApi(token, "answerCallbackQuery", {
          callback_query_id: update.callback_query.id,
          text: `Switched to train ${parsed.trainNo}`,
        });
      }
    }
  }

  if (chatId && update.message?.text === "/start" && token) {
    await telegramApi(token, "sendMessage", {
      chat_id: chatId,
      text: `Fog Mode connected.\n\nYour chat id: \`${chatId}\`\n\nPaste this into the web app under Telegram chat id, then tap Start monitoring.`,
      parse_mode: "Markdown",
    });
  }

  return json(200, { ok: true });
}
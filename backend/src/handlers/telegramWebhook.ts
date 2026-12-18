import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyResultV2,
} from "aws-lambda";
import { json, parseBody } from "../http/response.js";
import { getTrip, saveTrip } from "../store/tripStore.js";

type TelegramUpdate = {
  message?: { chat: { id: number }; text?: string };
  callback_query?: {
    message?: { chat: { id: number } };
    data?: string;
  };
};

export async function handler(
  event: APIGatewayProxyEventV2
): Promise<APIGatewayProxyResultV2> {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (secret && event.queryStringParameters?.secret !== secret) {
    return json(403, { error: "forbidden" });
  }

  const update = parseBody<TelegramUpdate>(event.body);
  if (!update) return json(400, { error: "bad body" });

  const chatId =
    update.callback_query?.message?.chat.id ?? update.message?.chat.id;
  const data = update.callback_query?.data;

  if (chatId && data?.startsWith("sw:")) {
    const trainNo = data.slice(3);
    const tripId = event.queryStringParameters?.tripId;
    if (tripId) {
      const trip = await getTrip(tripId);
      if (trip) {
        trip.switchedLeg2TrainNo = trainNo;
        trip.leg2 = { ...trip.leg2, trainNo };
        await saveTrip(trip);
      }
    }
    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (token) {
      await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          callback_query_id: (update as { callback_query?: { id: string } })
            .callback_query?.id,
          text: `Switched to train ${trainNo}`,
        }),
      });
    }
  }

  if (chatId && update.message?.text === "/start") {
    return json(200, {
      ok: true,
      chatId,
      hint: "Link this chatId when creating a trip",
    });
  }

  return json(200, { ok: true });
}
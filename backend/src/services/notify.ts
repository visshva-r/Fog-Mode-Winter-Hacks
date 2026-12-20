import { PublishCommand, SNSClient } from "@aws-sdk/client-sns";
import type { TripRecord } from "./tripEvaluator.js";
import type { AlternativeTrain } from "../core/types.js";
import { getTelegramCredentials } from "./telegramCredentials.js";

const sns = new SNSClient({ region: process.env.AWS_REGION ?? "ap-south-1" });

export type NotifyPayload = {
  trip: TripRecord;
  expectedBufferMinutes: number;
  worstCaseBufferMinutes: number;
  bestCaseBufferMinutes: number;
  reason: string;
  alternatives: AlternativeTrain[];
};

function formatSignedMinutes(minutes: number): string {
  const rounded = Math.round(minutes);
  return `${rounded > 0 ? "+" : ""}${rounded}`;
}

export async function publishConnectionAlert(
  payload: NotifyPayload
): Promise<void> {
  const topicArn = process.env.ALERT_TOPIC_ARN;
  if (!topicArn) {
    console.log("ALERT_TOPIC_ARN not set, skip SNS", payload.reason);
    return;
  }
  const alt = payload.alternatives[0];
  const altLine = alt
    ? ` Next timetable option: ${alt.trainNo}, ${formatSignedMinutes(alt.transferMarginMinutes)} min transfer margin.`
    : "";
  const body =
    `Fog Mode: ${payload.reason}. Current buffer estimate ` +
    `${formatSignedMinutes(payload.expectedBufferMinutes)} min; modeled range ` +
    `${formatSignedMinutes(payload.worstCaseBufferMinutes)} to ` +
    `${formatSignedMinutes(payload.bestCaseBufferMinutes)} min. ` +
    `Trip ${payload.trip.tripId}.${altLine}`;
  await sns.send(
    new PublishCommand({
      TopicArn: topicArn,
      Message: body,
      Subject: `Fog Mode ${payload.trip.state}`,
    })
  );
}

export async function sendTelegramAlert(
  chatId: string,
  tripId: string,
  text: string,
  alternatives: AlternativeTrain[]
): Promise<void> {
  if (!chatId) return;
  const { botToken } = await getTelegramCredentials();

  const switchableAlternatives = alternatives
    .filter((alternative) => alternative.transferMarginMinutes >= 0)
    .slice(0, 3);
  const keyboard =
    switchableAlternatives.length > 0
      ? {
          inline_keyboard: switchableAlternatives.map((a) => [
            {
              text: `Switch to ${a.trainNo} (${formatSignedMinutes(a.transferMarginMinutes)} min)`,
              callback_data: `sw:${tripId}:${a.trainNo}`,
            },
          ]),
        }
      : undefined;

  let res: Response;
  try {
    res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        reply_markup: keyboard,
      }),
    });
  } catch {
    throw new Error("Telegram sendMessage request failed");
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => res.statusText);
    throw new Error(`Telegram sendMessage failed (${res.status}): ${errText}`);
  }
}

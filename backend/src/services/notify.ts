import { PublishCommand, SNSClient } from "@aws-sdk/client-sns";
import type { TripRecord } from "./tripEvaluator.js";
import type { AlternativeTrain } from "../core/types.js";

const sns = new SNSClient({ region: process.env.AWS_REGION ?? "ap-south-1" });

export type NotifyPayload = {
  trip: TripRecord;
  probability: number;
  reason: string;
  alternatives: AlternativeTrain[];
};

export async function publishConnectionAlert(payload: NotifyPayload): Promise<void> {
  const topicArn = process.env.ALERT_TOPIC_ARN;
  if (!topicArn) {
    console.log("ALERT_TOPIC_ARN not set, skip SNS", payload.reason);
    return;
  }
  const alt = payload.alternatives[0];
  const altLine = alt
    ? ` Next option: ${alt.trainNo} (${Math.round(alt.catchProbability * 100)}% catch).`
    : "";
  const body = `Fog Mode: ${payload.reason}. Connection chance ${payload.probability}%. Trip ${payload.trip.tripId}.${altLine}`;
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
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token || !chatId) return;

  const keyboard =
    alternatives.length > 0
      ? {
          inline_keyboard: alternatives.slice(0, 3).map((a) => [
            {
              text: `Switch to ${a.trainNo}`,
              callback_data: `sw:${tripId}:${a.trainNo}`,
            },
          ]),
        }
      : undefined;

  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      reply_markup: keyboard,
    }),
  });
}
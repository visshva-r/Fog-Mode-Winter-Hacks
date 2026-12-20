import { formatMinutesToClock } from "../core/alternatives.js";
import { appendSnapshot, saveTrip } from "../store/tripStore.js";
import { getProvider } from "./providerFactory.js";
import { evaluateTrip, type TripRecord } from "./tripEvaluator.js";
import { publishConnectionAlert, sendTelegramAlert } from "./notify.js";

export async function runEvaluationForTrip(trip: TripRecord) {
  const provider = await getProvider(trip.provider);
  const { trip: updated, result } = await evaluateTrip(trip, provider);

  await appendSnapshot(updated.tripId, {
    state: updated.state,
    leg1Delay: result.leg1Status.delayMinutes,
    leg2Delay: result.leg2Status.delayMinutes,
    uncertaintyMinutes: result.risk.uncertaintyMinutes,
    bufferMinutes: result.risk.expectedBufferMinutes,
    cancelled: result.leg1Status.cancelled || result.leg2Status.cancelled,
  });

  if (result.alert.shouldNotify) {
    const formatSigned = (minutes: number) =>
      `${minutes > 0 ? "+" : ""}${Math.round(minutes)}`;
    const bufferText =
      `Current buffer estimate ${formatSigned(result.risk.expectedBufferMinutes)} min; ` +
      `modeled range ${formatSigned(result.risk.worstCaseBufferMinutes)} to ` +
      `${formatSigned(result.risk.bestCaseBufferMinutes)} min.`;
    const deliveries: Promise<unknown>[] = [
      publishConnectionAlert({
        trip: updated,
        expectedBufferMinutes: result.risk.expectedBufferMinutes,
        worstCaseBufferMinutes: result.risk.worstCaseBufferMinutes,
        bestCaseBufferMinutes: result.risk.bestCaseBufferMinutes,
        reason: result.alert.reason,
        alternatives: result.alternatives,
      }),
    ];
    if (updated.telegramChatId) {
      const altText = result.alternatives[0]
        ? ` Next: ${result.alternatives[0].trainNo} dep ${formatMinutesToClock(result.alternatives[0].departureMinutes)}.`
        : "";
      deliveries.push(
        sendTelegramAlert(
          updated.telegramChatId,
          updated.tripId,
          `${result.alert.reason}. ${bufferText}${altText}`,
          result.alternatives
        )
      );
    }
    const settled = await Promise.allSettled(deliveries);
    for (const r of settled) {
      if (r.status === "rejected") {
        console.error("Alert delivery error:", r.reason);
      }
    }
  }

  await saveTrip(updated);
  return { trip: updated, result };
}

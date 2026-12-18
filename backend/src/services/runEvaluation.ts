import { formatMinutesToClock } from "../core/alternatives.js";
import { appendSnapshot, saveTrip } from "../store/tripStore.js";
import { getProvider } from "./providerFactory.js";
import { evaluateTrip, type TripRecord } from "./tripEvaluator.js";
import { publishConnectionAlert, sendTelegramAlert } from "./notify.js";

export async function runEvaluationForTrip(trip: TripRecord) {
  const provider = getProvider(trip.provider);
  const { trip: updated, result } = await evaluateTrip(trip, provider);

  await saveTrip(updated);
  await appendSnapshot(updated.tripId, {
    probability: result.risk.connectionProbability,
    state: updated.state,
    leg1Delay: result.leg1Status.delayMinutes,
    leg2Delay: result.leg2Status.delayMinutes,
  });

  if (result.alert.shouldNotify) {
    const probability = Math.round(result.risk.connectionProbability * 100);
    await publishConnectionAlert({
      trip: updated,
      probability,
      reason: result.alert.reason,
      alternatives: result.alternatives,
    });
    if (updated.telegramChatId) {
      const altText = result.alternatives[0]
        ? ` Next: ${result.alternatives[0].trainNo} dep ${formatMinutesToClock(result.alternatives[0].departureMinutes)}.`
        : "";
      await sendTelegramAlert(
        updated.telegramChatId,
        updated.tripId,
        `${result.alert.reason} — ${probability}% make-it chance.${altText}`,
        result.alternatives
      );
    }
  }

  return { trip: updated, result };
}
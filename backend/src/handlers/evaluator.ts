import { listActiveTrips } from "../store/tripStore.js";
import { runEvaluationForTrip } from "../services/runEvaluation.js";

export async function handler(): Promise<{ evaluated: number; failed: number }> {
  const trips = await listActiveTrips();
  let evaluated = 0;
  let failed = 0;
  for (const trip of trips) {
    try {
      await runEvaluationForTrip(trip);
      evaluated += 1;
    } catch (err) {
      failed += 1;
      console.error(`Failed evaluating trip ${trip.tripId}:`, err);
    }
  }
  return { evaluated, failed };
}

import { listActiveTrips } from "../store/tripStore.js";
import { runEvaluationForTrip } from "../services/runEvaluation.js";

export async function handler(): Promise<{ evaluated: number }> {
  const trips = await listActiveTrips();
  let evaluated = 0;
  for (const trip of trips) {
    await runEvaluationForTrip(trip);
    evaluated += 1;
  }
  return { evaluated };
}
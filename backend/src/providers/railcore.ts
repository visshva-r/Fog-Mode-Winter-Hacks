import type { TrainStatusProvider } from "./types.js";
import type { TrainRunSnapshot } from "../core/types.js";

/** Live provider (RailCore). Set RAILCORE_API_KEY in env. */
export class RailCoreProvider implements TrainStatusProvider {
  readonly mode = "live" as const;
  constructor(private readonly apiKey: string) {}

  async getRunStatus(
    trainNo: string,
    journeyDateIso: string,
    _replayAnchorMs?: number
  ): Promise<TrainRunSnapshot> {
    if (!this.apiKey) {
      throw new Error("RAILCORE_API_KEY not set");
    }
    const url = `https://ir.railcore.tech/v1/trains/${trainNo}/live?date=${journeyDateIso}&max_age=0`;
    const res = await fetch(url, {
      headers: { "X-RailCore-Key": this.apiKey },
    });
    if (!res.ok) {
      throw new Error(`RailCore ${res.status}`);
    }
    const data = (await res.json()) as {
      delay_minutes?: number;
      freshness?: { age_seconds?: number };
      current_station_code?: string;
      status?: string;
    };
    const ageSec = data.freshness?.age_seconds ?? 120;
    const cancelled = data.status === "CANCELLED";
    return {
      trainNo,
      delayMinutes: cancelled ? 999 : Math.max(0, data.delay_minutes ?? 0),
      reportAgeMinutes: Math.round(ageSec / 60),
      lastUpdateIso: new Date().toISOString(),
      cancelled,
    };
  }
}
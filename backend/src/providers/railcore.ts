import type { TrainStatusProvider } from "./types.js";
import type { TrainRunSnapshot } from "../core/types.js";

/** Live provider (RailCore); production credentials are loaded from Secrets Manager. */
export class RailCoreProvider implements TrainStatusProvider {
  readonly mode = "live" as const;
  constructor(private readonly apiKey: string) {}

  async getRunStatus(
    trainNo: string,
    journeyDateIso: string,
    _replayAnchorMs?: number,
    _replaySpeed?: number
  ): Promise<TrainRunSnapshot> {
    if (!this.apiKey) {
      throw new Error("RailCore API key is not configured");
    }
    const url = `https://ir.railcore.tech/v1/trains/${encodeURIComponent(
      trainNo
    )}/live?date=${encodeURIComponent(journeyDateIso)}&max_age=0`;
    const res = await fetch(url, {
      headers: { "X-RailCore-Key": this.apiKey },
    });
    if (!res.ok) {
      throw new Error(`RailCore HTTP ${res.status}`);
    }
    const data = (await res.json()) as {
      delay_minutes?: number;
      freshness?: { age_seconds?: number };
      current_station_code?: string;
      platform?: string;
      status?: string;
    };
    const cancelled = data.status === "CANCELLED";
    const ageSec = data.freshness?.age_seconds;
    const delayMinutes = data.delay_minutes;
    if (typeof ageSec !== "number" || !Number.isFinite(ageSec) || ageSec < 0) {
      throw new Error("RailCore response is missing a valid freshness age");
    }
    if (cancelled) {
      return {
        trainNo,
        delayMinutes: 999,
        reportAgeMinutes: Math.round(ageSec / 60),
        platform: data.platform,
        lastUpdateIso: new Date().toISOString(),
        cancelled: true,
      };
    }
    if (typeof delayMinutes !== "number" || !Number.isFinite(delayMinutes)) {
      throw new Error("RailCore response is missing a valid train delay");
    }
    return {
      trainNo,
      delayMinutes: Math.max(0, delayMinutes),
      reportAgeMinutes: Math.round(ageSec / 60),
      platform: data.platform,
      lastUpdateIso: new Date().toISOString(),
    };
  }
}

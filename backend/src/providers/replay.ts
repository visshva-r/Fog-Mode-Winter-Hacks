import type { TrainStatusProvider } from "./types.js";
import type { TrainRunSnapshot } from "../core/types.js";
import fogDay from "../../data/replays/fog-day.json" with { type: "json" };

type ReplayFrame = {
  offsetMinutes: number;
  trains: Record<string, { delayMinutes: number; reportAgeMinutes: number; cancelled?: boolean }>;
};

export class ReplayProvider implements TrainStatusProvider {
  readonly mode = "replay" as const;
  private speed = 30;

  constructor(speed = 30) {
    this.speed = speed;
  }

  setSpeed(speed: number): void {
    this.speed = Math.max(1, speed);
  }

  private frameAt(startMs: number): ReplayFrame {
    const elapsedSimMinutes =
      ((Date.now() - startMs) / 1000 / 60) * this.speed;
    const frames = fogDay.frames as ReplayFrame[];
    let chosen = frames[0];
    for (const f of frames) {
      if (f.offsetMinutes <= elapsedSimMinutes) chosen = f;
      else break;
    }
    return chosen;
  }

  async getRunStatus(
    trainNo: string,
    _journeyDateIso: string,
    replayAnchorMs?: number
  ): Promise<TrainRunSnapshot> {
    const startMs = replayAnchorMs ?? Date.now();
    const frame = this.frameAt(startMs);
    const t = frame.trains[trainNo] ?? {
      delayMinutes: 0,
      reportAgeMinutes: 5,
    };
    return {
      trainNo,
      delayMinutes: t.delayMinutes,
      reportAgeMinutes: t.reportAgeMinutes,
      lastUpdateIso: new Date().toISOString(),
      cancelled: t.cancelled,
    };
  }
}
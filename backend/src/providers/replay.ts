import type { TrainStatusProvider } from "./types.js";
import type { TrainRunSnapshot } from "../core/types.js";
import fogDay from "../../data/replays/fog-day.json" with { type: "json" };

type ReplayFrame = {
  offsetMinutes: number;
  trains: Record<
    string,
    { delayMinutes: number; reportAgeMinutes: number; cancelled?: boolean }
  >;
};

export class ReplayProvider implements TrainStatusProvider {
  readonly mode = "replay" as const;
  private speed = 60;

  constructor(speed = 60) {
    this.speed = speed;
  }

  setSpeed(speed: number): void {
    this.speed = Math.max(1, speed);
  }

  private frameAt(startMs: number, speedOverride?: number): ReplayFrame {
    const speed = Math.max(1, speedOverride ?? this.speed);
    const elapsedSimMinutes = ((Date.now() - startMs) / 1000 / 60) * speed;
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
    replayAnchorMs?: number,
    replaySpeed?: number
  ): Promise<TrainRunSnapshot> {
    const startMs = replayAnchorMs ?? Date.now();
    const frame = this.frameAt(startMs, replaySpeed);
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

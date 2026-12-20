import type { TrainStatusProvider } from "./types.js";
import type { ReplayScenario, TrainRunSnapshot } from "../core/types.js";
import fogDay from "../../data/replays/fog-day.json" with { type: "json" };

type ReplayFrame = {
  offsetMinutes: number;
  trains: Record<
    string,
    { delayMinutes: number; reportAgeMinutes: number; cancelled?: boolean }
  >;
};

const frames = fogDay.frames as ReplayFrame[];

export const REPLAY_SCENARIOS: readonly ReplayScenario[] = [
  "fog_buildup",
  "recovery",
  "cancellation",
] as const;

function framesForScenario(
  scenario: ReplayScenario,
  cancelledTrainNo: string
): ReplayFrame[] {
  if (scenario === "recovery") {
    const offsets = [0, 15, 35, 55, 75];
    const reversed = [frames[4], frames[3], frames[2], frames[1], frames[0]].filter(
      (f): f is ReplayFrame => Boolean(f)
    );
    return reversed.map((frame, idx) => ({
      offsetMinutes: offsets[idx] ?? idx * 15,
      trains: frame.trains,
    }));
  }
  if (scenario === "cancellation") {
    const base0 = frames[0];
    const base1 = frames[1] ?? frames[0];
    if (!base0 || !base1) return frames;
    const cancelledTrains: ReplayFrame["trains"] = {};
    for (const [trainNo, snap] of Object.entries(base1.trains)) {
      cancelledTrains[trainNo] = trainNo === cancelledTrainNo
        ? { delayMinutes: 999, reportAgeMinutes: 35, cancelled: true }
        : snap;
    }
    return [
      { offsetMinutes: 0, trains: base0.trains },
      { offsetMinutes: 15, trains: cancelledTrains },
    ];
  }
  return frames;
}

export function replayTrainNumbers(): string[] {
  const [first, ...remaining] = frames;
  if (!first) return [];
  return Object.keys(first.trains)
    .filter((trainNo) =>
      remaining.every((frame) => Object.hasOwn(frame.trains, trainNo))
    )
    .sort();
}

export class ReplayProvider implements TrainStatusProvider {
  readonly mode = "replay" as const;
  private speed = 60;

  constructor(speed = 60) {
    this.speed = speed;
  }

  setSpeed(speed: number): void {
    this.speed = Math.max(1, speed);
  }

  private frameAt(
    startMs: number,
    speedOverride?: number,
    scenario: ReplayScenario = "fog_buildup",
    cancelledTrainNo = "12303"
  ): ReplayFrame {
    const activeFrames = framesForScenario(scenario, cancelledTrainNo);
    const speed = Math.max(1, speedOverride ?? this.speed);
    const elapsedSimMinutes = ((Date.now() - startMs) / 1000 / 60) * speed;
    let chosen = activeFrames[0];
    for (const f of activeFrames) {
      if (f.offsetMinutes <= elapsedSimMinutes) chosen = f;
      else break;
    }
    return chosen;
  }

  async getRunStatus(
    trainNo: string,
    _journeyDateIso: string,
    replayAnchorMs?: number,
    replaySpeed?: number,
    replayScenario: ReplayScenario = "fog_buildup",
    cancelledTrainNo = trainNo
  ): Promise<TrainRunSnapshot> {
    const startMs = replayAnchorMs ?? Date.now();
    const frame = this.frameAt(
      startMs,
      replaySpeed,
      replayScenario,
      cancelledTrainNo
    );
    const t = frame.trains[trainNo];
    if (!t) {
      throw new Error(
        `Replay data for train ${trainNo} is unavailable at this scenario point. No on-time status was assumed.`
      );
    }
    return {
      trainNo,
      delayMinutes: t.delayMinutes,
      reportAgeMinutes: t.reportAgeMinutes,
      lastUpdateIso: new Date().toISOString(),
      cancelled: t.cancelled,
    };
  }
}

import type { ReplayScenario, TrainRunSnapshot } from "../core/types.js";

export type ProviderMode = "replay" | "live";

export interface TrainStatusProvider {
  readonly mode: ProviderMode;
  getRunStatus(
    trainNo: string,
    journeyDateIso: string,
    replayAnchorMs?: number,
    replaySpeed?: number,
    replayScenario?: ReplayScenario,
    cancelledTrainNo?: string
  ): Promise<TrainRunSnapshot>;
}

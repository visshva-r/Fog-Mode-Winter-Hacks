import { ReplayProvider } from "../providers/replay.js";
import { RailCoreProvider } from "../providers/railcore.js";
import type { TrainStatusProvider } from "../providers/types.js";
import type { ProviderKind } from "./tripEvaluator.js";

/** 60× sim time: full SAFE→MISSED arc in ~2 min wall clock for demo video. */
const replaySingleton = new ReplayProvider(60);

export function getProvider(kind: ProviderKind): TrainStatusProvider {
  if (kind === "live") {
    return new RailCoreProvider(process.env.RAILCORE_API_KEY ?? "");
  }
  return replaySingleton;
}

export function getReplayProvider(): ReplayProvider {
  return replaySingleton;
}
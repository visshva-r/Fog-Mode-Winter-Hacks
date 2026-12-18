import { ReplayProvider } from "../providers/replay.js";
import { RailCoreProvider } from "../providers/railcore.js";
import type { TrainStatusProvider } from "../providers/types.js";
import type { ProviderKind } from "./tripEvaluator.js";

const replaySingleton = new ReplayProvider(30);

export function getProvider(kind: ProviderKind): TrainStatusProvider {
  if (kind === "live") {
    return new RailCoreProvider(process.env.RAILCORE_API_KEY ?? "");
  }
  return replaySingleton;
}

export function getReplayProvider(): ReplayProvider {
  return replaySingleton;
}
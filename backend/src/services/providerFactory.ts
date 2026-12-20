import { ReplayProvider } from "../providers/replay.js";
import { RailCoreProvider } from "../providers/railcore.js";
import type { TrainStatusProvider } from "../providers/types.js";
import type { ProviderKind } from "./tripEvaluator.js";
import { getRailCoreApiKey } from "./railcoreCredentials.js";

/** 60× sim time: full SAFE→MISSED arc in ~2 min wall clock for demo video. */
const replaySingleton = new ReplayProvider(60);

export async function getProvider(
  kind: ProviderKind
): Promise<TrainStatusProvider> {
  if (kind === "live") {
    return new RailCoreProvider(await getRailCoreApiKey());
  }
  return replaySingleton;
}

export function getReplayProvider(): ReplayProvider {
  return replaySingleton;
}
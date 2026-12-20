import { readJsonSecret } from "./awsSecretStore.js";

let cached: { apiKey: string; expiresAt: number } | undefined;

export async function getRailCoreApiKey(): Promise<string> {
  if (process.env.FOGMODE_STORE === "memory") {
    const apiKey = process.env.RAILCORE_API_KEY;
    if (!apiKey) throw new Error("RailCore API key is not configured");
    return apiKey;
  }

  const secretArn = process.env.RAILCORE_SECRET_ARN;
  if (!secretArn) {
    throw new Error("RailCore is disabled because RAILCORE_SECRET_ARN is not configured");
  }
  if (cached && cached.expiresAt > Date.now()) return cached.apiKey;

  const secret = await readJsonSecret(secretArn);
  if (
    !secret ||
    typeof secret !== "object" ||
    typeof (secret as Record<string, unknown>).apiKey !== "string" ||
    !(secret as Record<string, string>).apiKey.trim()
  ) {
    throw new Error("RailCore secret is missing a valid apiKey");
  }

  const apiKey = (secret as Record<string, string>).apiKey;
  cached = { apiKey, expiresAt: Date.now() + 5 * 60 * 1000 };
  return apiKey;
}

export async function railCoreCredentialsReady(): Promise<boolean> {
  if (
    !process.env.RAILCORE_SECRET_ARN &&
    process.env.FOGMODE_STORE !== "memory"
  ) {
    return false;
  }
  try {
    await getRailCoreApiKey();
    return true;
  } catch {
    console.error("RailCore credentials are unavailable; live mode remains disabled.");
    return false;
  }
}

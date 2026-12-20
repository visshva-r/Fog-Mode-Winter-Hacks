import { readJsonSecret } from "./awsSecretStore.js";

export type TelegramCredentials = {
  botToken: string;
  webhookSecret: string;
  botUsername: string;
};

let cached: { credentials: TelegramCredentials; expiresAt: number } | undefined;

function isSecretToken(value: string): boolean {
  return value.length >= 1 && value.length <= 256 && /^[A-Za-z0-9_-]+$/.test(value);
}

function validateCredentials(value: unknown): TelegramCredentials {
  if (!value || typeof value !== "object") {
    throw new Error("Telegram secret must be a JSON object");
  }
  const record = value as Record<string, unknown>;
  if (
    typeof record.botToken !== "string" ||
    !record.botToken.trim() ||
    typeof record.webhookSecret !== "string" ||
    !isSecretToken(record.webhookSecret)
  ) {
    throw new Error("Telegram secret is missing valid botToken or webhookSecret");
  }

  return {
    botToken: record.botToken,
    webhookSecret: record.webhookSecret,
    botUsername:
      typeof record.botUsername === "string" && record.botUsername.trim()
        ? record.botUsername.replace(/^@/, "").trim()
        : process.env.TELEGRAM_BOT_USERNAME || "fog_mode_bot",
  };
}

export async function getTelegramCredentials(): Promise<TelegramCredentials> {
  if (process.env.FOGMODE_STORE === "memory") {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
    if (!token || !secret || !isSecretToken(secret)) {
      throw new Error("Telegram credentials are not configured for local mode");
    }
    return validateCredentials({
      botToken: token,
      webhookSecret: secret,
      botUsername: process.env.TELEGRAM_BOT_USERNAME,
    });
  }

  const secretArn = process.env.TELEGRAM_SECRET_ARN;
  if (!secretArn) {
    throw new Error("Telegram is disabled because TELEGRAM_SECRET_ARN is not configured");
  }
  if (cached && cached.expiresAt > Date.now()) return cached.credentials;

  const credentials = validateCredentials(await readJsonSecret(secretArn));
  cached = { credentials, expiresAt: Date.now() + 5 * 60 * 1000 };
  return credentials;
}

export async function telegramCredentialsReady(): Promise<boolean> {
  if (
    !process.env.TELEGRAM_SECRET_ARN &&
    process.env.FOGMODE_STORE !== "memory"
  ) {
    return false;
  }
  try {
    await getTelegramCredentials();
    return true;
  } catch {
    console.error("Telegram credentials are unavailable; integration remains disabled.");
    return false;
  }
}

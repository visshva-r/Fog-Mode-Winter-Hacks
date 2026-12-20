import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export function createTripAccessToken(): {
  accessToken: string;
  accessTokenHash: string;
} {
  const accessToken = randomBytes(13).toString("hex");
  return {
    accessToken,
    accessTokenHash: hashAccessToken(accessToken),
  };
}

function hashAccessToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function tripAccessTokenMatches(
  token: string | undefined,
  expectedHash: string | undefined
): boolean {
  if (!token || !expectedHash) return false;
  const actual = Buffer.from(hashAccessToken(token), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

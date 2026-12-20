const DEPLOYED_API =
  "https://1i75nifyw2.execute-api.ap-south-1.amazonaws.com";

function apiBase(): string {
  const fromEnv = import.meta.env.VITE_API_URL?.replace(/\/$/, "");
  if (fromEnv) return fromEnv;
  if (import.meta.env.PROD) return DEPLOYED_API;
  return "/api";
}

const API_BASE = apiBase();

const ACCESS_TOKEN_PREFIX = "fogmode:trip-access:";

function accessTokenFor(tripId: string): string | null {
  return window.localStorage.getItem(`${ACCESS_TOKEN_PREFIX}${tripId}`);
}

function storeAccessToken(tripId: string, token: string): void {
  if (!/^[0-9a-f]{26}$/i.test(token)) {
    throw new Error("The API returned an invalid trip access token.");
  }
  window.localStorage.setItem(`${ACCESS_TOKEN_PREFIX}${tripId}`, token);
}

function ensureAccessTokenStorageAvailable(): void {
  const key = `${ACCESS_TOKEN_PREFIX}storage-check`;
  try {
    window.localStorage.setItem(key, "0".repeat(26));
    window.localStorage.removeItem(key);
  } catch {
    throw new Error(
      "Enable browser storage before creating a private trip so its access token can be saved."
    );
  }
}

export function telegramStartPayload(tripId: string): string | null {
  const token = accessTokenFor(tripId);
  return token ? `${tripId}_${token}` : null;
}

let lastApiLatencyMs: number | null = null;

export function getLastApiLatencyMs(): number | null {
  return lastApiLatencyMs;
}

async function request<T>(
  path: string,
  init?: RequestInit,
  tripId?: string
): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set("Content-Type", "application/json");
  if (tripId) {
    const token = accessTokenFor(tripId);
    if (!token) {
      throw new Error(
        "This trip is private to the browser that created it; its access token is unavailable."
      );
    }
    headers.set("Authorization", `Bearer ${token}`);
  }
  const started = performance.now();
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  });
  lastApiLatencyMs = Math.max(1, Math.round(performance.now() - started));
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error ?? res.statusText);
  }
  return res.json() as Promise<T>;
}

export type LegPlan = {
  trainNo: string;
  trainName?: string;
  fromStation: string;
  toStation: string;
  scheduledDepartureMinutes: number;
  scheduledArrivalMinutes: number;
  platform?: string;
};

export type ReplayScenario = "fog_buildup" | "recovery" | "cancellation";

export type Trip = {
  tripId: string;
  state: string;
  provider: "replay" | "live";
  replaySpeed?: number;
  replayScenario?: ReplayScenario;
  monitoringActive: boolean;
  telegramConnected: boolean;
  transferMinutesOverride?: number;
  switchedLeg2TrainNo?: string;
  leg1: LegPlan;
  leg2: LegPlan;
  alerts: { at: string; reason: string }[];
};

export type Alternative = {
  trainNo: string;
  trainName: string;
  departure: string;
  departureMinutes: number;
  transferMarginMinutes: number;
};

export type EvaluateResponse = {
  trip: Trip;
  bufferMinutes: number;
  worstCaseBufferMinutes: number;
  bestCaseBufferMinutes: number;
  uncertaintyMinutes: number;
  transferMinutes: number;
  scheduledGapMinutes: number;
  leg1ArrivalWindow: { earliest: number; latest: number };
  leg2DepartureWindow: { earliest: number; latest: number };
  alert: { state: string; shouldNotify: boolean; reason: string };
  leg1: {
    delayMinutes: number;
    reportAgeMinutes: number;
    cancelled?: boolean;
  };
  leg2: {
    delayMinutes: number;
    reportAgeMinutes: number;
    cancelled?: boolean;
  };
  alternatives: Alternative[];
};

export type SnapshotItem = {
  ts: string;
  state: string;
  leg1Delay: number;
  leg2Delay: number;
  uncertaintyMinutes?: number;
  bufferMinutes?: number;
  cancelled?: boolean;
};

export async function getHealth() {
  return request<{
    ok: boolean;
    service: string;
    tripAccessTokens?: boolean;
    liveConfigured?: boolean;
    telegramConfigured?: boolean;
    telegramStatus?: "ready" | "unavailable" | "disabled";
    botUsername?: string;
    providerDataValidation?: boolean;
    replayTrainNumbers?: string[];
    replayScenarios?: ReplayScenario[];
    region?: string;
  }>("/health");
}

export async function createTrip(body: {
  leg1: LegPlan;
  leg2: LegPlan;
  traveller: { heavyLuggage: boolean; elderlyOrKids: boolean };
  journeyDateIso: string;
  provider: "replay" | "live";
  replaySpeed: number;
  replayScenario?: ReplayScenario;
  transferMinutesOverride?: number;
}) {
  ensureAccessTokenStorageAvailable();
  const health = await getHealth();
  if (health.tripAccessTokens !== true) {
    throw new Error(
      "The API update is still in progress. Try again after trip privacy support is enabled; no trip was created."
    );
  }
  if (health.providerDataValidation !== true) {
    throw new Error(
      "The API update is still in progress. Try again after provider data validation is enabled; no trip was created."
    );
  }
  if (body.provider === "replay") {
    const supportedTrainNumbers = health.replayTrainNumbers ?? [];
    const unsupported = [body.leg1.trainNo, body.leg2.trainNo].filter(
      (trainNo) => !supportedTrainNumbers.includes(trainNo.trim())
    );
    if (unsupported.length > 0) {
      throw new Error(
        `Fog Replay has no synthetic delay data for: ${unsupported.join(", ")}. Choose supported trains or use Live status if available.`
      );
    }
  }
  const response = await request<{
    trip: Trip;
    accessToken: string;
    botUsername?: string;
  }>("/trips", {
    method: "POST",
    body: JSON.stringify(body),
  });
  storeAccessToken(response.trip.tripId, response.accessToken);
  return {
    trip: response.trip,
    botUsername: response.botUsername,
  };
}

export async function getTrip(tripId: string) {
  return request<{ trip: Trip }>(`/trips/${tripId}`, undefined, tripId);
}

export async function evaluateTrip(tripId: string) {
  return request<EvaluateResponse>(
    `/trips/${tripId}/evaluate`,
    { method: "POST" },
    tripId
  );
}

export async function switchLeg2(tripId: string, trainNo: string) {
  return request<EvaluateResponse>(
    `/trips/${tripId}/switch`,
    {
      method: "POST",
      body: JSON.stringify({ trainNo }),
    },
    tripId
  );
}

export async function getSnapshots(tripId: string) {
  return request<{ snapshots: SnapshotItem[] }>(
    `/trips/${tripId}/snapshots`,
    undefined,
    tripId
  );
}

export async function stopMonitoring(tripId: string) {
  return request<{ trip: Trip }>(
    `/trips/${tripId}/stop`,
    { method: "POST" },
    tripId
  );
}

export async function resetReplay(tripId: string) {
  return request<{ reset: boolean; tripId: string }>("/replay/reset", {
    method: "POST",
    body: JSON.stringify({ tripId }),
  }, tripId);
}

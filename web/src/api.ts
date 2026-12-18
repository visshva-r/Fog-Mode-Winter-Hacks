const DEPLOYED_API =
  "https://1i75nifyw2.execute-api.ap-south-1.amazonaws.com";

function apiBase(): string {
  const fromEnv = import.meta.env.VITE_API_URL?.replace(/\/$/, "");
  if (fromEnv) return fromEnv;
  if (import.meta.env.PROD) return DEPLOYED_API;
  return "/api";
}

const API_BASE = apiBase();

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error ?? res.statusText);
  }
  return res.json() as Promise<T>;
}

export type Trip = {
  tripId: string;
  state: string;
  lastProbability?: number;
  leg1: { trainNo: string; fromStation: string; toStation: string };
  leg2: { trainNo: string; fromStation: string; toStation: string };
  alerts: { at: string; reason: string }[];
};

export async function createTrip(body: object) {
  return request<{ trip: Trip }>("/trips", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function evaluateTrip(tripId: string) {
  return request<{
    trip: Trip;
    probability: number;
    bufferMinutes: number;
    uncertaintyMinutes: number;
    transferMinutes: number;
    alert: { state: string; shouldNotify: boolean; reason: string };
    leg1: { delayMinutes: number; reportAgeMinutes: number };
    leg2: { delayMinutes: number; reportAgeMinutes: number };
    alternatives: {
      trainNo: string;
      trainName: string;
      departure: string;
      catchProbability: number;
    }[];
  }>(`/trips/${tripId}/evaluate`, { method: "POST" });
}

export async function resetReplay(tripId: string) {
  return request<{ reset: boolean }>("/replay/reset", {
    method: "POST",
    body: JSON.stringify({ tripId }),
  });
}

export async function stopMonitoring(tripId: string) {
  return request<{ trip: Trip }>(`/trips/${tripId}/stop`, { method: "POST" });
}
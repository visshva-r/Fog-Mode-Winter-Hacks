import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  createTrip,
  evaluateTrip,
  getHealth,
  getSnapshots,
  getTrip,
  resetReplay,
  stopMonitoring,
  switchLeg2,
  telegramStartPayload,
  type Alternative,
  type EvaluateResponse,
  type LegPlan,
  type SnapshotItem,
  type Trip,
} from "./api";

type CorridorPreset = {
  id: string;
  label: string;
  subtitle: string;
  scheduleNote: string;
  leg1: LegPlan;
  leg2: LegPlan;
};

const PRESETS: CorridorPreset[] = [
  {
    id: "cnb-ndls-asr",
    label: "Kanpur → New Delhi → Amritsar",
    subtitle: "12303 Poorva Exp + 12029 Swarna Shatabdi · 75m connection",
    scheduleNote:
      "12303 is listed for Sun/Tue/Wed/Sat; confirm service for your travel date.",
    leg1: {
      trainNo: "12303",
      trainName: "Poorva Express",
      fromStation: "CNB",
      toStation: "NDLS",
      scheduledDepartureMinutes: 7, // 00:07
      scheduledArrivalMinutes: 365, // 06:05
    },
    leg2: {
      trainNo: "12029",
      trainName: "Swarn Shatabdi",
      fromStation: "NDLS",
      toStation: "ASR",
      scheduledDepartureMinutes: 440, // 07:20
      scheduledArrivalMinutes: 810, // 13:30
    },
  },
  {
    id: "pryj-ndls-cdg",
    label: "Prayagraj → New Delhi → Chandigarh",
    subtitle: "12417 Prayagraj Exp + 12011 Kalka Shatabdi · 25m connection",
    scheduleNote:
      "The second leg departs the next day; replay delays are synthetic, not live railway data.",
    leg1: {
      trainNo: "12417",
      trainName: "Prayagraj Express",
      fromStation: "PRYJ",
      toStation: "NDLS",
      scheduledDepartureMinutes: 1330, // 22:10
      scheduledArrivalMinutes: 1875, // 07:15 next day
    },
    leg2: {
      trainNo: "12011",
      trainName: "Kalka Shatabdi",
      fromStation: "NDLS",
      toStation: "CDG",
      scheduledDepartureMinutes: 1900, // 07:40 next day
      scheduledArrivalMinutes: 2099, // 10:59 next day
    },
  },
  {
    id: "lko-ndls-cdg",
    label: "Lucknow → New Delhi → Chandigarh",
    subtitle: "12419 Gomti Exp + 12045 Chandigarh Shatabdi · 4h 15m connection",
    scheduleNote:
      "A comfortable-buffer comparison corridor; confirm service for your travel date.",
    leg1: {
      trainNo: "12419",
      trainName: "Gomti Express",
      fromStation: "LKO",
      toStation: "NDLS",
      scheduledDepartureMinutes: 345, // 05:45
      scheduledArrivalMinutes: 900, // 15:00
    },
    leg2: {
      trainNo: "12045",
      trainName: "Chandigarh Shatabdi",
      fromStation: "NDLS",
      toStation: "CDG",
      scheduledDepartureMinutes: 1155, // 19:15
      scheduledArrivalMinutes: 1355, // 22:35
    },
  },
];

function formatClock(minutes: number): string {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  const min = m % 60;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

function formatSignedMinutes(minutes: number): string {
  const rounded = Math.round(minutes);
  return `${rounded > 0 ? "+" : ""}${rounded} min`;
}

function parseClock(hhmm: string, fallback: number): number {
  const parts = hhmm.split(":");
  if (parts.length !== 2) return fallback;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return fallback;
  const dayOffset = Math.floor(fallback / 1440) * 1440;
  return dayOffset + Math.max(0, Math.min(1439, h * 60 + m));
}

function formatScheduleTime(minutes: number): string {
  const dayOffset = Math.floor(minutes / 1440);
  return `${formatClock(minutes)}${dayOffset > 0 ? ` (+${dayOffset}d)` : ""}`;
}

function localDateToday(): string {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 10);
}

function itineraryError(
  leg1: LegPlan,
  leg2: LegPlan,
  journeyDate: string
): string | null {
  if (!journeyDate) return "Choose a journey date.";
  if (!leg1.trainNo.trim() || !leg2.trainNo.trim()) {
    return "Enter train numbers for both legs.";
  }
  const f1 = leg1.fromStation.trim().toUpperCase();
  const t1 = leg1.toStation.trim().toUpperCase();
  const f2 = leg2.fromStation.trim().toUpperCase();
  const t2 = leg2.toStation.trim().toUpperCase();
  if (!f1 || !t1 || !f2 || !t2) {
    return "Enter origin, transfer, and destination station codes.";
  }
  if (f1 === t1 || f2 === t2) {
    return "Each leg must have different departure and arrival stations.";
  }
  if (t1 !== f2) {
    return "Both legs must use the same transfer station.";
  }
  if (leg1.scheduledArrivalMinutes <= leg1.scheduledDepartureMinutes) {
    return "Leg 1 must arrive after it departs.";
  }
  if (leg2.scheduledArrivalMinutes <= leg2.scheduledDepartureMinutes) {
    return "Leg 2 must arrive after it departs.";
  }
  const connectionGap =
    leg2.scheduledDepartureMinutes - leg1.scheduledArrivalMinutes;
  if (connectionGap <= 0 || connectionGap > 24 * 60) {
    return "Leg 2 must depart after leg 1 arrives, within 24 hours.";
  }
  return null;
}

function transferOverrideError(value: string): string | null {
  if (!value.trim()) return null;
  const minutes = Number(value);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 180) {
    return "Confirmed transfer time must be a whole number from 1 to 180 minutes.";
  }
  return null;
}

function stateColor(state: string, pending: boolean): string {
  if (pending) return "text-slate-300";
  switch (state) {
    case "SAFE":
      return "text-fog-safe";
    case "WATCH":
      return "text-fog-watch";
    case "AT_RISK":
      return "text-fog-risk";
    case "MISSED":
      return "text-fog-missed";
    default:
      return "text-slate-300";
  }
}

function stateBorderBg(state: string, pending: boolean): string {
  if (pending) return "border-slate-700 bg-slate-800/40 text-slate-300";
  switch (state) {
    case "SAFE":
      return "border-emerald-700/60 bg-emerald-950/40 text-emerald-300";
    case "WATCH":
      return "border-yellow-700/60 bg-yellow-950/40 text-yellow-300";
    case "AT_RISK":
      return "border-orange-700/60 bg-orange-950/40 text-orange-300";
    case "MISSED":
      return "border-red-700/60 bg-red-950/40 text-red-300";
    default:
      return "border-slate-700 bg-slate-800/40 text-slate-300";
  }
}

function OverlapTimeline({
  evalData,
}: {
  evalData: EvaluateResponse;
}) {
  const { leg1ArrivalWindow, leg2DepartureWindow, transferMinutes } = evalData;
  const minT = Math.min(
    leg1ArrivalWindow.earliest,
    leg2DepartureWindow.earliest - transferMinutes
  ) - 10;
  const maxT = Math.max(leg1ArrivalWindow.latest + transferMinutes, leg2DepartureWindow.latest) + 10;
  const span = Math.max(30, maxT - minT);
  const pct = (val: number) =>
    Math.max(0, Math.min(100, ((val - minT) / span) * 100));

  const l1Left = pct(leg1ArrivalWindow.earliest);
  const l1Width = Math.max(4, pct(leg1ArrivalWindow.latest) - l1Left);
  const transferLeft = pct(leg1ArrivalWindow.latest);
  const transferWidth = Math.max(
    3,
    pct(leg1ArrivalWindow.latest + transferMinutes) - transferLeft
  );
  const l2Left = pct(leg2DepartureWindow.earliest);
  const l2Width = Math.max(4, pct(leg2DepartureWindow.latest) - l2Left);

  return (
    <div className="mt-4 rounded-lg bg-fog-bg/70 border border-fog-border/70 p-3 space-y-2">
      <div className="flex flex-wrap justify-between items-center gap-2 text-xs">
        <span className="text-slate-300 font-medium">
          Connection overlap timeline
        </span>
        <span className="text-slate-500">
          Transfer walk: {transferMinutes} min · Uncertainty: ±{evalData.uncertaintyMinutes} min
        </span>
      </div>
      <div className="relative h-8 rounded bg-slate-900/90 border border-slate-800 overflow-hidden">
        {/* Leg 1 arrival uncertainty window */}
        <div
          className="absolute top-1 h-2.5 rounded bg-amber-500/80"
          style={{ left: `${l1Left}%`, width: `${l1Width}%` }}
          title={`Leg 1 arrival window: ${formatClock(leg1ArrivalWindow.earliest)}–${formatClock(leg1ArrivalWindow.latest)}`}
        />
        {/* Required transfer walk */}
        <div
          className="absolute top-1 h-2.5 rounded-r bg-slate-500/60 border-l border-slate-300/40"
          style={{ left: `${transferLeft}%`, width: `${transferWidth}%` }}
          title={`Transfer walk: ${transferMinutes} min`}
        />
        {/* Leg 2 departure window */}
        <div
          className="absolute bottom-1 h-2.5 rounded bg-blue-500/85"
          style={{ left: `${l2Left}%`, width: `${l2Width}%` }}
          title={`Leg 2 departure window: ${formatClock(leg2DepartureWindow.earliest)}–${formatClock(leg2DepartureWindow.latest)}`}
        />
      </div>
      <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-400">
        <span>
          <span className="inline-block w-2 h-2 rounded-sm bg-amber-500 mr-1.5" />
          Leg 1 arr: {formatScheduleTime(leg1ArrivalWindow.earliest)}–{formatScheduleTime(leg1ArrivalWindow.latest)}
        </span>
        <span>
          <span className="inline-block w-2 h-2 rounded-sm bg-blue-500 mr-1.5" />
          Leg 2 dep: {formatScheduleTime(leg2DepartureWindow.earliest)}–{formatScheduleTime(leg2DepartureWindow.latest)}
        </span>
      </div>
    </div>
  );
}

function SnapshotChart({ snapshots }: { snapshots: SnapshotItem[] }) {
  const points = snapshots.filter(
    (snapshot): snapshot is SnapshotItem & { bufferMinutes: number } =>
      typeof snapshot.bufferMinutes === "number" &&
      Number.isFinite(snapshot.bufferMinutes)
  );
  if (points.length < 2) return null;
  const w = 520;
  const h = 84;
  const pad = 8;
  const min = Math.min(0, ...points.map((snapshot) => snapshot.bufferMinutes));
  const max = Math.max(0, ...points.map((snapshot) => snapshot.bufferMinutes));
  const span = Math.max(1, max - min);
  const yFor = (value: number) => pad + ((max - value) / span) * (h - pad * 2);
  const pts = points.map((s, idx) => {
    const x =
      pad + (idx / Math.max(1, points.length - 1)) * (w - pad * 2);
    const y = yFor(s.bufferMinutes);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const last = points[points.length - 1];
  return (
    <div className="rounded-xl border border-fog-border bg-fog-card p-5 space-y-2">
      <div className="flex justify-between items-center text-xs">
        <span className="font-medium text-slate-200">
          DynamoDB transfer-buffer history ({points.length} samples)
        </span>
        <span className="text-slate-400">
          Latest: {formatSignedMinutes(last.bufferMinutes)} · L1 +{last.leg1Delay}m
        </span>
      </div>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full h-20 rounded bg-fog-bg/60 border border-fog-border/50"
        preserveAspectRatio="none"
      >
        <line
          x1={pad}
          y1={yFor(0)}
          x2={w - pad}
          y2={yFor(0)}
          stroke="#334155"
          strokeDasharray="4 4"
          strokeWidth="1"
        />
        <polyline
          fill="none"
          stroke="#3b82f6"
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
          points={pts.join(" ")}
        />
      </svg>
    </div>
  );
}

export default function App() {
  const [presetId, setPresetId] = useState(PRESETS[0].id);
  const [leg1, setLeg1] = useState<LegPlan>(PRESETS[0].leg1);
  const [leg2, setLeg2] = useState<LegPlan>(PRESETS[0].leg2);
  const [journeyDate, setJourneyDate] = useState(localDateToday);
  const [showCustom, setShowCustom] = useState(false);
  const [provider, setProvider] = useState<"replay" | "live">("replay");
  const [replaySpeed, setReplaySpeed] = useState<number>(60);
  const [arrivalPlatform, setArrivalPlatform] = useState("");
  const [departurePlatform, setDeparturePlatform] = useState("");
  const [transferMinutesOverride, setTransferMinutesOverride] = useState("");
  const [heavyLuggage, setHeavyLuggage] = useState(false);
  const [elderlyOrKids, setElderlyOrKids] = useState(false);
  const [liveConfigured, setLiveConfigured] = useState<boolean | null>(null);
  const [telegramConfigured, setTelegramConfigured] = useState(false);
  const [botUsername, setBotUsername] = useState("fog_mode_bot");

  const [trip, setTrip] = useState<Trip | null>(null);
  const [evalData, setEvalData] = useState<EvaluateResponse | null>(null);
  const [snapshots, setSnapshots] = useState<SnapshotItem[]>([]);
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);
  const inFlightRef = useRef(false);
  const currentItineraryError = itineraryError(leg1, leg2, journeyDate);
  const currentTransferError = transferOverrideError(transferMinutesOverride);
  const telegramPayload = trip ? telegramStartPayload(trip.tripId) : null;

  const selectedPreset = useMemo(
    () => PRESETS.find((p) => p.id === presetId) ?? PRESETS[0],
    [presetId]
  );

  const selectPreset = (id: string) => {
    const found = PRESETS.find((p) => p.id === id);
    if (!found) return;
    setPresetId(id);
    setLeg1(found.leg1);
    setLeg2(found.leg2);
    setArrivalPlatform("");
    setDeparturePlatform("");
    setTransferMinutesOverride("");
  };

  const refreshTrip = useCallback(async (tripId: string) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setLoading(true);
    try {
      const [evalResult, snapshotsResult] = await Promise.allSettled([
        evaluateTrip(tripId),
        getSnapshots(tripId),
      ]);
      if (evalResult.status === "rejected") throw evalResult.reason;
      const res = evalResult.value;
      setTrip(res.trip);
      setEvalData(res);
      if (snapshotsResult.status === "fulfilled") {
        setSnapshots(snapshotsResult.value.snapshots);
        setStatus(res.alert.reason);
      } else {
        setSnapshots([]);
        setStatus(
          `${res.alert.reason} Risk history unavailable: ${snapshotsResult.reason instanceof Error ? snapshotsResult.reason.message : "request failed"}.`
        );
      }
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Evaluation request failed.");
    } finally {
      inFlightRef.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    getHealth()
      .then((h) => {
        setLiveConfigured(h.liveConfigured === true);
        setTelegramConfigured(h.telegramConfigured === true);
        if (h.botUsername) setBotUsername(h.botUsername);
      })
      .catch((e: unknown) => {
        setLiveConfigured(false);
        setTelegramConfigured(false);
        setStatus(
          `Could not check API capabilities: ${e instanceof Error ? e.message : "request failed"}`
        );
      });

    const params = new URLSearchParams(window.location.search);
    const savedTripId = params.get("tripId");
    if (savedTripId) {
      getTrip(savedTripId)
        .then(({ trip: existing }) => {
          if (existing && existing.monitoringActive) {
            setTrip(existing);
            void refreshTrip(existing.tripId);
          }
        })
        .catch((error: unknown) => {
          params.delete("tripId");
          const q = params.toString();
          window.history.replaceState(
            null,
            "",
            `${window.location.pathname}${q ? `?${q}` : ""}`
          );
          setStatus(
            error instanceof Error ? error.message : "Trip could not be loaded."
          );
        });
    }
  }, [refreshTrip]);

  const startTrip = async () => {
    if (currentItineraryError) {
      setStatus(currentItineraryError);
      return;
    }
    if (currentTransferError) {
      setStatus(currentTransferError);
      return;
    }
    setLoading(true);
    setStatus("Creating trip...");
    try {
      const l1: LegPlan = {
        ...leg1,
        platform: arrivalPlatform.trim() || undefined,
      };
      const l2: LegPlan = {
        ...leg2,
        platform: departurePlatform.trim() || undefined,
      };
      const res = await createTrip({
        leg1: l1,
        leg2: l2,
        traveller: { heavyLuggage, elderlyOrKids },
        journeyDateIso: journeyDate,
        provider,
        replaySpeed,
        transferMinutesOverride: transferMinutesOverride.trim()
          ? Number(transferMinutesOverride)
          : undefined,
      });
      if (res.botUsername) setBotUsername(res.botUsername);
      setTrip(res.trip);
      setEvalData(null);
      setSnapshots([]);
      const params = new URLSearchParams(window.location.search);
      params.set("tripId", res.trip.tripId);
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}?${params.toString()}`
      );
      await refreshTrip(res.trip.tripId);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Trip creation failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleSwitchTrain = async (trainNo: string) => {
    if (!trip || inFlightRef.current) return;
    inFlightRef.current = true;
    setLoading(true);
    try {
      const res = await switchLeg2(trip.tripId, trainNo);
      const snapRes = await getSnapshots(trip.tripId).catch(() => ({
        snapshots: [],
      }));
      setTrip(res.trip);
      setEvalData(res);
      setSnapshots(snapRes.snapshots);
      setStatus(`Switched Leg 2 to ${trainNo}`);
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      inFlightRef.current = false;
      setLoading(false);
    }
  };

  const handleResetReplay = async () => {
    if (!trip || inFlightRef.current) return;
    setLoading(true);
    try {
      await resetReplay(trip.tripId);
      await refreshTrip(trip.tripId);
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const stopTrip = async () => {
    if (!trip) return;
    setLoading(true);
    try {
      await stopMonitoring(trip.tripId);
      setTrip(null);
      setEvalData(null);
      setSnapshots([]);
      const params = new URLSearchParams(window.location.search);
      params.delete("tripId");
      const q = params.toString();
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${q ? `?${q}` : ""}`
      );
      setStatus("Monitoring stopped.");
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!trip) return;
    const id = setInterval(() => {
      void refreshTrip(trip.tripId);
    }, 8000);
    return () => clearInterval(id);
  }, [trip, refreshTrip]);

  const isPending = evalData === null;
  const alternatives: Alternative[] = evalData?.alternatives ?? [];

  return (
    <div className="min-h-screen px-4 py-7 max-w-3xl mx-auto">
      <header className="mb-6">
        <p className="text-xs text-slate-400 uppercase tracking-wider font-medium">
          Winter travel · decision support
        </p>
        <h1 className="text-3xl font-semibold mt-1 tracking-tight">Fog Mode</h1>
        <p className="text-slate-400 mt-1.5 text-sm">
          Know when a late first train puts your connection at risk—and which backup is still catchable.
        </p>
      </header>

      {!trip ? (
        <section className="rounded-xl border border-fog-border bg-fog-card p-6 space-y-5">
          <label className="block space-y-1 text-sm">
            <span className="text-slate-300 font-medium">Travel date</span>
            <input
              type="date"
              value={journeyDate}
              onChange={(e) => setJourneyDate(e.target.value)}
              className="block rounded-lg border border-fog-border bg-fog-bg px-3 py-2 text-slate-100"
            />
            <span className="block text-xs text-slate-500">
              For overnight legs, the next day is shown as +1d. Check train operating days before using live status.
            </span>
          </label>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-medium">Plan your connection</h2>
              <button
                type="button"
                onClick={() => setShowCustom((v) => !v)}
                className="text-xs text-blue-400 hover:text-blue-300"
              >
                {showCustom ? "Hide route editor" : "Edit trains & times"}
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => selectPreset(p.id)}
                  aria-pressed={presetId === p.id}
                  className={`text-left rounded-lg border px-3 py-2.5 transition ${
                    presetId === p.id
                      ? "border-fog-accent bg-blue-950/30"
                      : "border-fog-border bg-fog-bg/50 hover:border-slate-600"
                  }`}
                >
                  <div className="text-sm font-medium text-slate-100">
                    {p.label}
                  </div>
                  <div className="text-xs text-slate-400">{p.subtitle}</div>
                </button>
              ))}
            </div>
            <p className="text-xs text-slate-400">{selectedPreset.scheduleNote}</p>
            <p className="text-xs text-slate-500">
              Fog Replay is a deterministic synthetic scenario; it does not represent live or historical train delays.
            </p>
          </div>

          {showCustom && (
            <div className="rounded-lg border border-fog-border bg-fog-bg/60 p-4 space-y-3 text-xs">
              <p className="font-medium text-slate-300">
                Custom itinerary ({leg1.fromStation} → {leg1.toStation} → {leg2.toStation})
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <label className="space-y-1">
                  <span className="text-slate-400">Leg 1 train</span>
                  <input
                    value={leg1.trainNo}
                    onChange={(e) => setLeg1({ ...leg1, trainNo: e.target.value })}
                    className="w-full rounded border border-fog-border bg-fog-card px-2 py-1.5 text-slate-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">From</span>
                  <input
                    value={leg1.fromStation}
                    onChange={(e) =>
                      setLeg1({ ...leg1, fromStation: e.target.value.toUpperCase() })
                    }
                    className="w-full rounded border border-fog-border bg-fog-card px-2 py-1.5 text-slate-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Transfer</span>
                  <input
                    value={leg1.toStation}
                    onChange={(e) => {
                      const code = e.target.value.toUpperCase();
                      setLeg1({ ...leg1, toStation: code });
                      setLeg2({ ...leg2, fromStation: code });
                    }}
                    className="w-full rounded border border-fog-border bg-fog-card px-2 py-1.5 text-slate-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">
                    Leg 1 dep · {formatScheduleTime(leg1.scheduledDepartureMinutes)}
                  </span>
                  <input
                    type="time"
                    value={formatClock(leg1.scheduledDepartureMinutes)}
                    onChange={(e) =>
                      setLeg1({
                        ...leg1,
                        scheduledDepartureMinutes: parseClock(
                          e.target.value,
                          leg1.scheduledDepartureMinutes
                        ),
                      })
                    }
                    className="w-full rounded border border-fog-border bg-fog-card px-2 py-1.5 text-slate-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">
                    Leg 1 arr · {formatScheduleTime(leg1.scheduledArrivalMinutes)}
                  </span>
                  <input
                    type="time"
                    value={formatClock(leg1.scheduledArrivalMinutes)}
                    onChange={(e) =>
                      setLeg1({
                        ...leg1,
                        scheduledArrivalMinutes: parseClock(
                          e.target.value,
                          leg1.scheduledArrivalMinutes
                        ),
                      })
                    }
                    className="w-full rounded border border-fog-border bg-fog-card px-2 py-1.5 text-slate-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Leg 2 train</span>
                  <input
                    value={leg2.trainNo}
                    onChange={(e) => setLeg2({ ...leg2, trainNo: e.target.value })}
                    className="w-full rounded border border-fog-border bg-fog-card px-2 py-1.5 text-slate-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Destination</span>
                  <input
                    value={leg2.toStation}
                    onChange={(e) =>
                      setLeg2({ ...leg2, toStation: e.target.value.toUpperCase() })
                    }
                    className="w-full rounded border border-fog-border bg-fog-card px-2 py-1.5 text-slate-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">
                    Leg 2 dep · {formatScheduleTime(leg2.scheduledDepartureMinutes)}
                  </span>
                  <input
                    type="time"
                    value={formatClock(leg2.scheduledDepartureMinutes)}
                    onChange={(e) =>
                      setLeg2({
                        ...leg2,
                        scheduledDepartureMinutes: parseClock(
                          e.target.value,
                          leg2.scheduledDepartureMinutes
                        ),
                      })
                    }
                    className="w-full rounded border border-fog-border bg-fog-card px-2 py-1.5 text-slate-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">
                    Leg 2 arr · {formatScheduleTime(leg2.scheduledArrivalMinutes)}
                  </span>
                  <input
                    type="time"
                    value={formatClock(leg2.scheduledArrivalMinutes)}
                    onChange={(e) =>
                      setLeg2({
                        ...leg2,
                        scheduledArrivalMinutes: parseClock(
                          e.target.value,
                          leg2.scheduledArrivalMinutes
                        ),
                      })
                    }
                    className="w-full rounded border border-fog-border bg-fog-card px-2 py-1.5 text-slate-100"
                  />
                </label>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div className="space-y-2">
              <span className="text-xs text-slate-400 uppercase tracking-wide">
                Traveller &amp; platform
              </span>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={heavyLuggage}
                  onChange={(e) => setHeavyLuggage(e.target.checked)}
                />
                Heavy luggage (+4 min)
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={elderlyOrKids}
                  onChange={(e) => setElderlyOrKids(e.target.checked)}
                />
                Elderly or kids (+6 min)
              </label>
              <label className="block space-y-1 pt-2 text-xs">
                <span className="text-slate-400">
                  Confirmed base transfer time (optional)
                </span>
                <input
                  type="number"
                  min={1}
                  max={180}
                  step={1}
                  value={transferMinutesOverride}
                  onChange={(e) => setTransferMinutesOverride(e.target.value)}
                  aria-label="Confirmed base transfer time in minutes"
                  aria-invalid={Boolean(currentTransferError)}
                  placeholder="Use station/platform default"
                  className="w-full rounded border border-fog-border bg-fog-bg px-2 py-1 text-slate-100"
                />
                <span className="block text-slate-500">
                  Enter only if you know the station route; luggage and mobility add-ons still apply.
                </span>
              </label>
              {currentTransferError && (
                <p className="text-amber-200" role="alert">
                  {currentTransferError}
                </p>
              )}
              <p className="pt-1 text-xs text-slate-400">
                Platform details (only used when both are confirmed)
              </p>
              <label className="flex items-center gap-2 text-xs">
                <span className="w-24 shrink-0 text-slate-400">Arrival</span>
                <input
                  type="text"
                  maxLength={8}
                  value={arrivalPlatform}
                  onChange={(e) => setArrivalPlatform(e.target.value)}
                  placeholder="Unknown"
                  aria-label="Confirmed arrival platform"
                  className="min-w-0 flex-1 rounded border border-fog-border bg-fog-bg px-2 py-1 text-slate-100"
                />
              </label>
              <label className="flex items-center gap-2 text-xs">
                <span className="w-24 shrink-0 text-slate-400">Departure</span>
                <input
                  type="text"
                  maxLength={8}
                  value={departurePlatform}
                  onChange={(e) => setDeparturePlatform(e.target.value)}
                  placeholder="Unknown"
                  aria-label="Confirmed departure platform"
                  className="min-w-0 flex-1 rounded border border-fog-border bg-fog-bg px-2 py-1 text-slate-100"
                />
              </label>
            </div>

            <div className="space-y-2">
              <span className="text-xs text-slate-400 uppercase tracking-wide">
                Data feed
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setProvider("replay")}
                  className={`flex-1 rounded-lg border py-1.5 text-xs font-medium ${
                    provider === "replay"
                      ? "border-fog-accent bg-blue-950/40 text-blue-200"
                      : "border-fog-border bg-fog-bg text-slate-400"
                  }`}
                >
                  Fog Replay
                </button>
                <button
                  type="button"
                  disabled={liveConfigured === false}
                  onClick={() => setProvider("live")}
                  aria-pressed={provider === "live"}
                  title={
                    liveConfigured === false
                      ? "Live status is unavailable until the server has a RailCore key."
                      : undefined
                  }
                  className={`flex-1 rounded-lg border py-1.5 text-xs font-medium ${
                    liveConfigured === false
                      ? "border-fog-border bg-fog-bg text-slate-600 cursor-not-allowed"
                      : provider === "live"
                      ? "border-fog-accent bg-blue-950/40 text-blue-200"
                      : "border-fog-border bg-fog-bg text-slate-400"
                  }`}
                >
                  Live RailCore
                </button>
              </div>
              {provider === "replay" ? (
                <label className="flex items-center justify-between gap-2 text-xs text-slate-400">
                  <span>Replay speed</span>
                  <select
                    value={replaySpeed}
                    onChange={(e) => setReplaySpeed(Number(e.target.value))}
                    className="rounded border border-fog-border bg-fog-bg px-2 py-1 text-slate-200"
                  >
                    <option value={30}>30× (~4 min)</option>
                    <option value={60}>60× (~2 min demo)</option>
                    <option value={120}>120× (~1 min fast)</option>
                  </select>
                </label>
              ) : (
                <p className="text-xs text-amber-200/80">
                  {liveConfigured === false
                    ? "Live RailCore is unavailable; this server has no configured provider key."
                    : liveConfigured === null
                      ? "Checking live provider availability…"
                      : "Queries running status via the RailCore adapter."}
                </p>
              )}
            </div>
          </div>

          {telegramConfigured ? (
            <p className="text-xs text-slate-500">
              After starting, use the private one-tap link to connect Telegram.
            </p>
          ) : (
            <p className="text-xs text-slate-500">
              Telegram alerts are disabled until bot credentials are stored securely.
            </p>
          )}

          {currentItineraryError && (
            <p className="text-sm text-amber-200" role="alert">
              {currentItineraryError}
            </p>
          )}

          <button
            type="button"
            disabled={
              loading ||
              Boolean(currentItineraryError) ||
              Boolean(currentTransferError)
            }
            onClick={() => void startTrip()}
            className="w-full rounded-lg bg-fog-accent text-white py-3 font-medium disabled:opacity-50"
          >
            {loading ? "Starting..." : "Start monitoring"}
          </button>
        </section>
      ) : (
        <section className="space-y-4">
          {/* Itinerary header */}
          <div className="rounded-xl border border-fog-border bg-fog-card p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-slate-100">
                  {trip.leg1.trainNo} {trip.leg1.fromStation}→{trip.leg1.toStation}
                </span>
                <span className="text-slate-500">·</span>
                <span className="font-semibold text-slate-100">
                  {trip.leg2.trainNo} {trip.leg2.fromStation}→{trip.leg2.toStation}
                </span>
                {trip.switchedLeg2TrainNo && (
                  <span className="text-xs px-2 py-0.5 rounded-full bg-blue-950/60 border border-blue-700/60 text-blue-300">
                    Switched
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-400">
                Sched {formatScheduleTime(trip.leg1.scheduledArrivalMinutes)} arr → {formatScheduleTime(trip.leg2.scheduledDepartureMinutes)} dep ·{" "}
                {trip.provider === "live"
                  ? "Live RailCore"
                  : `Fog Replay ${trip.replaySpeed ?? 60}×`}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void refreshTrip(trip.tripId)}
                disabled={loading}
                className="text-xs px-3 py-2 rounded border border-fog-border hover:bg-fog-border/50 disabled:opacity-50"
              >
                {loading ? "Evaluating..." : "Evaluate now"}
              </button>
              {trip.provider === "replay" && (
                <button
                  type="button"
                  onClick={() => void handleResetReplay()}
                  disabled={loading}
                  className="text-xs px-3 py-2 rounded border border-fog-border hover:bg-fog-border/50 disabled:opacity-50"
                >
                  Replay reset
                </button>
              )}
              <button
                type="button"
                onClick={() => void stopTrip()}
                disabled={loading}
                className="text-xs px-3 py-2 rounded border border-red-900/60 text-red-200 hover:bg-red-950/40 disabled:opacity-50"
              >
                Stop
              </button>
            </div>
          </div>

          {/* Buffer-range summary */}
          <div className="rounded-xl border border-fog-border bg-fog-card p-6">
            <div className="flex flex-wrap justify-between items-start gap-3">
              <div>
                <p className="text-sm text-slate-400">
                  Current modeled buffer
                </p>
                <div className="flex items-baseline gap-3 mt-1">
                  <p
                    className={`text-5xl font-bold tabular-nums ${stateColor(
                      trip.state,
                      isPending
                    )}`}
                  >
                    {evalData
                      ? formatSignedMinutes(evalData.bufferMinutes)
                      : "— min"}
                  </p>
                  <span
                    className={`text-xs px-2.5 py-1 rounded-full border font-medium ${stateBorderBg(
                      trip.state,
                      isPending
                    )}`}
                  >
                    {isPending ? "EVALUATING" : trip.state}
                  </span>
                </div>
              </div>
              {evalData && (
                <div className="text-right text-xs text-slate-400 space-y-1">
                  <div>
                    Freshness-based range:{" "}
                    <span className="text-slate-100 font-medium">
                      {formatSignedMinutes(evalData.worstCaseBufferMinutes)} to{" "}
                      {formatSignedMinutes(evalData.bestCaseBufferMinutes)}
                    </span>
                  </div>
                  <div>
                    Required transfer time:{" "}
                    <span className="text-slate-100 font-medium">
                      {evalData.transferMinutes} min
                      {trip.transferMinutesOverride
                        ? " (manual base + traveller needs)"
                        : ""}
                    </span>
                  </div>
                  <div>
                    Hysteresis:{" "}
                    <span className="text-slate-200">{evalData.alert.reason}</span>
                  </div>
                </div>
              )}
            </div>
            <p className="mt-3 text-xs text-slate-500">
              This is a scenario-based buffer estimate, not a probability. The range combines the most pessimistic and optimistic freshness bounds; it is not calibrated against historical outcomes.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Station defaults are planning assumptions, not measured platform routes. Use a manual override only when you have a confirmed route.
            </p>

            {evalData && (
              <>
                <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-lg bg-fog-bg/60 p-3">
                    <p className="text-slate-400 text-xs">
                      Leg 1 ({trip.leg1.trainNo}) delay
                    </p>
                    <p className="font-medium mt-0.5">
                      {evalData.leg1.cancelled
                        ? "CANCELLED"
                        : `${evalData.leg1.delayMinutes} min`}
                    </p>
                    <p className="text-xs text-slate-500">
                      Report {evalData.leg1.reportAgeMinutes} min ago
                    </p>
                  </div>
                  <div className="rounded-lg bg-fog-bg/60 p-3">
                    <p className="text-slate-400 text-xs">
                      Leg 2 ({trip.leg2.trainNo}) delay
                    </p>
                    <p className="font-medium mt-0.5">
                      {evalData.leg2.cancelled
                        ? "CANCELLED"
                        : `${evalData.leg2.delayMinutes} min`}
                    </p>
                    <p className="text-xs text-slate-500">
                      Report {evalData.leg2.reportAgeMinutes} min ago
                    </p>
                  </div>
                </div>
                <OverlapTimeline evalData={evalData} />
              </>
            )}
          </div>

          <SnapshotChart snapshots={snapshots} />

          {/* Telegram 1-tap connect if not linked */}
          {!trip.telegramConnected && telegramConfigured && telegramPayload ? (
            <div className="rounded-xl border border-fog-border bg-fog-card p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="text-slate-300">
                Want phone alerts with one-tap train switching?
              </div>
              <a
                href={`https://t.me/${botUsername}?start=${encodeURIComponent(telegramPayload)}`}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 rounded-lg bg-fog-accent text-white font-medium hover:opacity-90"
              >
                Connect Telegram in 1 tap
              </a>
            </div>
          ) : (
            trip.telegramConnected ? (
              <div className="rounded-xl border border-emerald-900/50 bg-emerald-950/20 px-4 py-2.5 text-xs text-emerald-300">
                Telegram alerts linked.
              </div>
            ) : null
          )}

          {/* Backup trains with in-app Switch */}
          {alternatives.length > 0 && (
            <div className="rounded-xl border border-fog-border bg-fog-card p-5">
              <h3 className="font-medium mb-3 text-sm">
                Schedule-based backup trains from {trip.leg2.fromStation}
              </h3>
              <p className="mb-3 text-xs text-slate-500">
                Ordered by the earliest timetable option that meets the modeled transfer requirement. No live delay or service-day verification is available for backup trains; a negative margin is too tight under this estimate.
              </p>
              <ul className="space-y-2 text-sm">
                {alternatives.map((a) => (
                  <li
                    key={a.trainNo}
                    className="flex flex-wrap items-center justify-between gap-2 border-b border-fog-border/50 pb-2 last:border-b-0 last:pb-0"
                  >
                    <div>
                      <span className="font-medium text-slate-100">
                        {a.trainNo} {a.trainName}
                      </span>
                      <span className="text-slate-400 text-xs ml-2">
                        dep {a.departure}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs text-slate-300 tabular-nums">
                        {a.transferMarginMinutes >= 0
                          ? `${formatSignedMinutes(a.transferMarginMinutes)} spare`
                          : `${Math.abs(Math.round(a.transferMarginMinutes))} min short`}
                      </span>
                      <button
                        type="button"
                        disabled={loading || a.transferMarginMinutes < 0}
                        aria-label={
                          a.transferMarginMinutes < 0
                            ? `Cannot switch to ${a.trainNo}: ${Math.abs(Math.round(a.transferMarginMinutes))} minutes short of the required transfer`
                            : `Switch to ${a.trainNo}`
                        }
                        title={
                          a.transferMarginMinutes < 0
                            ? "This timetable option does not leave enough time for the modeled transfer."
                            : undefined
                        }
                        onClick={() => void handleSwitchTrain(a.trainNo)}
                        className="text-xs px-2.5 py-1 rounded border border-fog-accent/70 text-blue-300 hover:bg-blue-950/40 disabled:opacity-50"
                      >
                        Switch
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {trip.alerts.length > 0 && (
            <div className="rounded-xl border border-fog-border bg-fog-card p-5">
              <h3 className="font-medium mb-2 text-sm">Alert log</h3>
              <ul className="text-xs space-y-1.5 text-slate-300">
                {trip.alerts.map((a, i) => (
                  <li key={i} className="flex justify-between gap-2">
                    <span>{a.reason}</span>
                    <span className="text-slate-500 shrink-0">
                      {new Date(a.at).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="text-xs text-slate-500 flex flex-wrap justify-between gap-2 px-1">
            <span>
              AWS: API Gateway · Lambda · DynamoDB ({snapshots.length} SNAP#) · EventBridge 1m · SNS
            </span>
            <span>Trip {trip.tripId.slice(0, 8)}</span>
          </div>
          <p className="px-1 text-xs text-slate-500">
            Private trip: refresh works in this browser. Clearing site data removes access.
          </p>
        </section>
      )}

      {!trip && status && (
        <p
          className="text-sm mt-5 text-amber-200 bg-amber-950/40 border border-amber-800/50 rounded-lg px-3 py-2"
          role="status"
        >
          {status}
        </p>
      )}
    </div>
  );
}

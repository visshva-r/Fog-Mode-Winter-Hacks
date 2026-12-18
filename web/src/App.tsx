import { useCallback, useEffect, useState } from "react";
import {
  createTrip,
  evaluateTrip,
  stopMonitoring,
  type Trip,
} from "./api";

const defaultLeg1 = {
  trainNo: "12303",
  trainName: "Poorva Express",
  fromStation: "LKO",
  toStation: "NDLS",
  scheduledDepartureMinutes: 360,
  scheduledArrivalMinutes: 780,
};

const defaultLeg2 = {
  trainNo: "12005",
  trainName: "Shatabdi to Chandigarh",
  fromStation: "NDLS",
  toStation: "CDG",
  scheduledDepartureMinutes: 870,
  scheduledArrivalMinutes: 990,
};

function stateColor(state: string): string {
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

export default function App() {
  const [trip, setTrip] = useState<Trip | null>(null);
  const [probability, setProbability] = useState<number | null>(null);
  const [buffer, setBuffer] = useState<number | null>(null);
  const [delays, setDelays] = useState<{ l1: number; l2: number; r1: number; r2: number } | null>(null);
  const [uncertainty, setUncertainty] = useState<number | null>(null);
  const [alternatives, setAlternatives] = useState<
    { trainNo: string; trainName: string; departure: string; catchProbability: number }[]
  >([]);
  const [status, setStatus] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [heavyLuggage, setHeavyLuggage] = useState(false);
  const [elderlyOrKids, setElderlyOrKids] = useState(false);
  const [telegramChatId, setTelegramChatId] = useState("");

  const startTrip = async () => {
    setLoading(true);
    setStatus("Creating trip...");
    try {
      const { trip: t } = await createTrip({
        leg1: defaultLeg1,
        leg2: defaultLeg2,
        traveller: { heavyLuggage, elderlyOrKids },
        provider: "replay",
        ...(telegramChatId.trim()
          ? { telegramChatId: telegramChatId.trim() }
          : {}),
      });
      setTrip(t);
      setStatus("Trip started. Use Evaluate or auto tick.");
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const tick = useCallback(async () => {
    if (!trip || loading) return;
    setLoading(true);
    try {
      const res = await evaluateTrip(trip.tripId);
      setTrip(res.trip);
      setProbability(res.probability);
      setBuffer(res.bufferMinutes);
      setDelays({
        l1: res.leg1.delayMinutes,
        l2: res.leg2.delayMinutes,
        r1: res.leg1.reportAgeMinutes,
        r2: res.leg2.reportAgeMinutes,
      });
      setAlternatives(res.alternatives);
      setUncertainty(res.uncertaintyMinutes);
      setStatus(res.alert.reason);
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [trip, loading]);

  const stopTrip = async () => {
    if (!trip) return;
    setLoading(true);
    try {
      await stopMonitoring(trip.tripId);
      setTrip(null);
      setProbability(null);
      setBuffer(null);
      setUncertainty(null);
      setDelays(null);
      setAlternatives([]);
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
      void tick();
    }, 8000);
    return () => clearInterval(id);
  }, [trip, tick]);

  return (
    <div className="min-h-screen px-4 py-8 max-w-3xl mx-auto">
      <header className="mb-8">
        <p className="text-sm text-slate-400 uppercase tracking-wide">Winter travel</p>
        <h1 className="text-3xl font-semibold mt-1">Fog Mode</h1>
        <p className="text-slate-400 mt-2 text-sm">
          Connection guardian for two-leg train journeys when running status is patchy.
        </p>
      </header>

      {!trip ? (
        <section className="rounded-xl border border-fog-border bg-fog-card p-6 space-y-4">
          <h2 className="font-medium">Plan your connection</h2>
          <p className="text-sm text-slate-400">
            Demo route: Lucknow → New Delhi → Chandigarh (replay mode for fog scenario).
          </p>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={heavyLuggage} onChange={(e) => setHeavyLuggage(e.target.checked)} />
            Heavy luggage (more transfer time)
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={elderlyOrKids} onChange={(e) => setElderlyOrKids(e.target.checked)} />
            Elderly or kids with me
          </label>
          <label className="block text-sm space-y-1">
            <span className="text-slate-400">Telegram chat id (optional)</span>
            <input
              type="text"
              inputMode="numeric"
              placeholder="Message your bot /start to get this"
              value={telegramChatId}
              onChange={(e) => setTelegramChatId(e.target.value)}
              className="w-full rounded-lg border border-fog-border bg-fog-bg px-3 py-2 text-slate-100 placeholder:text-slate-600"
            />
          </label>
          <button
            type="button"
            disabled={loading}
            onClick={() => void startTrip()}
            className="w-full rounded-lg bg-fog-accent text-white py-3 font-medium disabled:opacity-50"
          >
            Start monitoring
          </button>
        </section>
      ) : (
        <section className="space-y-4">
          <div className="rounded-xl border border-fog-border bg-fog-card p-6">
            <div className="flex justify-between items-start">
              <div>
                <p className="text-sm text-slate-400">Connection chance</p>
                <p className={`text-5xl font-bold tabular-nums ${stateColor(trip.state)}`}>
                  {probability ?? "—"}%
                </p>
                <p className={`text-sm mt-1 font-medium ${stateColor(trip.state)}`}>{trip.state}</p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void tick()}
                  disabled={loading}
                  className="text-sm px-3 py-2 rounded border border-fog-border hover:bg-fog-border/50"
                >
                  Evaluate now
                </button>
                <button
                  type="button"
                  onClick={() => void stopTrip()}
                  disabled={loading}
                  className="text-sm px-3 py-2 rounded border border-red-900/60 text-red-200 hover:bg-red-950/40"
                >
                  Stop
                </button>
              </div>
            </div>
            {buffer !== null && (
              <p className="text-sm text-slate-400 mt-4">
                Expected buffer after transfer: <span className="text-slate-200">{buffer} min</span>
                {uncertainty !== null && (
                  <span className="block text-xs mt-1 text-slate-500">
                    Status uncertainty window: ±{uncertainty} min (stale reports widen risk)
                  </span>
                )}
              </p>
            )}
            {delays && (
              <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-lg bg-fog-bg/60 p-3">
                  <p className="text-slate-400">Leg 1 delay</p>
                  <p className="font-medium">{delays.l1} min</p>
                  <p className="text-xs text-slate-500">Report {delays.r1} min ago</p>
                </div>
                <div className="rounded-lg bg-fog-bg/60 p-3">
                  <p className="text-slate-400">Leg 2 delay</p>
                  <p className="font-medium">{delays.l2} min</p>
                  <p className="text-xs text-slate-500">Report {delays.r2} min ago</p>
                </div>
              </div>
            )}
            <p className="text-xs text-amber-200/80 mt-4">
              Replay mode · 60× fog scenario (~2 min to peak risk)
            </p>
          </div>

          {alternatives.length > 0 && (
            <div className="rounded-xl border border-fog-border bg-fog-card p-6">
              <h3 className="font-medium mb-3">If you miss this connection</h3>
              <ul className="space-y-2 text-sm">
                {alternatives.map((a) => (
                  <li key={a.trainNo} className="flex justify-between border-b border-fog-border/50 pb-2">
                    <span>
                      {a.trainNo} {a.trainName} · dep {a.departure}
                    </span>
                    <span className="text-slate-400">{Math.round(a.catchProbability * 100)}% catch</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {trip.alerts.length > 0 && (
            <div className="rounded-xl border border-fog-border bg-fog-card p-6">
              <h3 className="font-medium mb-2">Alerts</h3>
              <ul className="text-sm space-y-1 text-slate-300">
                {trip.alerts.map((a, i) => (
                  <li key={i}>{a.reason}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {status && (
        <p
          className={`text-sm mt-6 ${
            trip ? "text-slate-500" : "text-amber-200 bg-amber-950/40 border border-amber-800/50 rounded-lg px-3 py-2"
          }`}
          role="status"
        >
          {status}
        </p>
      )}
    </div>
  );
}
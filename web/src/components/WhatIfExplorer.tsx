import { useMemo, useState } from "react";
import type { CopyDict } from "../i18n";

function uncertaintyFromAge(ageMinutes: number): number {
  if (ageMinutes <= 5) return 3;
  if (ageMinutes <= 15) return 8;
  if (ageMinutes <= 30) return 15;
  return 25;
}

function classifyBuffer(
  expected: number,
  worst: number,
  best: number,
  cancelled: boolean
): "SAFE" | "WATCH" | "AT_RISK" | "MISSED" {
  if (cancelled || best < 0) return "MISSED";
  if (expected < 0) return "AT_RISK";
  if (worst < 0) return "WATCH";
  return "SAFE";
}

function signed(min: number): string {
  const r = Math.round(min);
  return `${r > 0 ? "+" : ""}${r} min`;
}

function badgeClass(state: "SAFE" | "WATCH" | "AT_RISK" | "MISSED"): string {
  switch (state) {
    case "SAFE":
      return "border-emerald-700/60 bg-emerald-950/40 text-emerald-300";
    case "WATCH":
      return "border-yellow-700/60 bg-yellow-950/40 text-yellow-300";
    case "AT_RISK":
      return "border-orange-700/60 bg-orange-950/40 text-orange-300";
    case "MISSED":
      return "border-red-700/60 bg-red-950/40 text-red-300";
  }
}

export function WhatIfExplorer({
  scheduledGapMinutes,
  defaultTransferMinutes = 26,
  copy,
}: {
  scheduledGapMinutes: number;
  defaultTransferMinutes?: number;
  copy: CopyDict;
}) {
  const [leg1Delay, setLeg1Delay] = useState(45);
  const [leg2Delay, setLeg2Delay] = useState(10);
  const [reportAge, setReportAge] = useState(12);
  const [transferMin, setTransferMin] = useState(defaultTransferMinutes);
  const [cancelled, setCancelled] = useState(false);

  const calc = useMemo(() => {
    const u = uncertaintyFromAge(reportAge);
    const l2EarliestDelay = Math.max(0, leg2Delay - u);
    const l2LatestDelay = leg2Delay + u;
    const l1LatestDelay = leg1Delay + u;
    const l1EarliestDelay = leg1Delay - u;
    const expected = cancelled
      ? -999
      : scheduledGapMinutes + leg2Delay - leg1Delay - transferMin;
    const worst = cancelled
      ? -999
      : scheduledGapMinutes + l2EarliestDelay - l1LatestDelay - transferMin;
    const best = cancelled
      ? -999
      : scheduledGapMinutes + l2LatestDelay - l1EarliestDelay - transferMin;
    const state = classifyBuffer(expected, worst, best, cancelled);
    return { u, expected, worst, best, state };
  }, [scheduledGapMinutes, leg1Delay, leg2Delay, reportAge, transferMin, cancelled]);

  // Visual bar range centered around 0 min (-90..+90 clamped)
  const minAxis = Math.min(-60, calc.worst === -999 ? -60 : calc.worst - 10);
  const maxAxis = Math.max(60, calc.best === -999 ? 60 : calc.best + 10);
  const span = Math.max(1, maxAxis - minAxis);
  const pct = (v: number) =>
    Math.max(0, Math.min(100, ((v - minAxis) / span) * 100));

  const zeroLeft = pct(0);
  const barLeft = cancelled ? 0 : pct(calc.worst);
  const barWidth = cancelled ? 100 : Math.max(3, pct(calc.best) - barLeft);

  return (
    <details className="rounded-xl border border-fog-border bg-fog-card p-5 text-sm">
      <summary className="cursor-pointer list-none flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium text-slate-100">{copy.whatIfTitle}</span>
        <span className="text-[11px] px-2 py-0.5 rounded-full border border-slate-700 bg-slate-800/70 text-slate-300">
          {copy.whatIfBadge}
        </span>
      </summary>

      <div className="mt-4 space-y-4">
        <p className="text-xs text-slate-400">{copy.whatIfNote}</p>

        <div className="rounded-lg border border-fog-border/70 bg-fog-bg/60 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-baseline gap-2.5">
              <span className="text-2xl font-bold tabular-nums text-slate-100">
                {cancelled ? copy.whatIfCancelled : signed(calc.expected)}
              </span>
              <span
                className={`text-xs px-2 py-0.5 rounded-full border font-medium ${badgeClass(calc.state)}`}
              >
                {calc.state}
              </span>
            </div>
            <div className="text-xs text-slate-400 tabular-nums">
              {copy.whatIfGap}: {scheduledGapMinutes}m · {copy.whatIfStaleness}: ±{calc.u}m
            </div>
          </div>

          <div className="relative h-5 rounded bg-slate-900 border border-slate-800 overflow-hidden">
            <div
              className={`absolute top-1 bottom-1 rounded ${
                cancelled || calc.best < 0
                  ? "bg-red-500/75"
                  : calc.expected < 0
                    ? "bg-orange-500/75"
                    : calc.worst < 0
                      ? "bg-yellow-500/75"
                      : "bg-emerald-500/75"
              }`}
              style={{ left: `${barLeft}%`, width: `${barWidth}%` }}
            />
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-white/80"
              style={{ left: `${zeroLeft}%` }}
              title="0 min cutoff"
            />
          </div>
          <div className="flex justify-between text-[11px] text-slate-400 tabular-nums">
            <span>{cancelled ? copy.whatIfCancelled : signed(calc.worst)}</span>
            <span>0 min</span>
            <span>{cancelled ? copy.whatIfCancelled : signed(calc.best)}</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="space-y-1">
            <span className="flex justify-between text-slate-300">
              <span>{copy.whatIfLeg1}</span>
              <span className="tabular-nums text-slate-100">{leg1Delay} min</span>
            </span>
            <input
              type="range"
              min={0}
              max={180}
              value={leg1Delay}
              disabled={cancelled}
              onChange={(e) => setLeg1Delay(Number(e.target.value))}
              className="w-full accent-blue-500"
            />
          </label>
          <label className="space-y-1">
            <span className="flex justify-between text-slate-300">
              <span>{copy.whatIfLeg2}</span>
              <span className="tabular-nums text-slate-100">{leg2Delay} min</span>
            </span>
            <input
              type="range"
              min={0}
              max={120}
              value={leg2Delay}
              disabled={cancelled}
              onChange={(e) => setLeg2Delay(Number(e.target.value))}
              className="w-full accent-blue-500"
            />
          </label>
          <label className="space-y-1">
            <span className="flex justify-between text-slate-300">
              <span>{copy.whatIfAge}</span>
              <span className="tabular-nums text-slate-100">{reportAge} min (±{calc.u}m)</span>
            </span>
            <input
              type="range"
              min={2}
              max={60}
              value={reportAge}
              onChange={(e) => setReportAge(Number(e.target.value))}
              className="w-full accent-amber-500"
            />
          </label>
          <label className="space-y-1">
            <span className="flex justify-between text-slate-300">
              <span>{copy.whatIfTransfer}</span>
              <span className="tabular-nums text-slate-100">{transferMin} min</span>
            </span>
            <input
              type="range"
              min={10}
              max={90}
              value={transferMin}
              onChange={(e) => setTransferMin(Number(e.target.value))}
              className="w-full accent-slate-400"
            />
          </label>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={cancelled}
            onChange={(e) => setCancelled(e.target.checked)}
          />
          {copy.whatIfCancel}
        </label>
      </div>
    </details>
  );
}

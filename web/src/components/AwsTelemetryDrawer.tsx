import type { CopyDict } from "../i18n";

export function AwsTelemetryDrawer({
  region,
  latencyMs,
  tripAccessTokens,
  providerDataValidation,
  liveConfigured,
  telegramStatus,
  replayTrainCount,
  snapshotCount,
  copy,
}: {
  region: string;
  latencyMs: number | null;
  tripAccessTokens: boolean | null;
  providerDataValidation: boolean | null;
  liveConfigured: boolean | null;
  telegramStatus: "ready" | "unavailable" | "disabled" | null;
  replayTrainCount: number;
  snapshotCount?: number;
  copy: CopyDict;
}) {
  const flows = [
    {
      label: copy.awsRequestPath,
      nodes: [
        { name: "Amplify", sub: "React UI" },
        { name: "API Gateway", sub: "HTTP API" },
        { name: "API Lambda", sub: "Node 22" },
        { name: "DynamoDB", sub: "gsi1 + TTL" },
      ],
    },
    {
      label: copy.awsMonitoringPath,
      nodes: [
        { name: "EventBridge", sub: "1m + DLQ" },
        { name: "Evaluator Lambda", sub: "Node 22" },
        { name: "DynamoDB", sub: "Trip + snapshots" },
        { name: "SNS", sub: "Email" },
      ],
    },
  ];

  const statusLabel = (value: boolean | null) =>
    value === true ? copy.enabled : value === false ? copy.disabled : "…";

  return (
    <details className="rounded-xl border border-fog-border bg-fog-card p-5 text-xs">
      <summary className="cursor-pointer list-none flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium text-sm text-slate-100">{copy.awsTitle}</span>
        <span className="text-[11px] px-2 py-0.5 rounded-full border border-blue-800/60 bg-blue-950/40 text-blue-300">
          AWS · {region}
        </span>
      </summary>

      <div className="mt-4 space-y-3">
        <div className="space-y-3">
          {flows.map((flow) => (
            <div key={flow.label}>
              <p className="mb-1.5 text-[11px] text-slate-400">{flow.label}</p>
              <div className="flex flex-wrap items-center gap-1.5">
                {flow.nodes.map((n, idx) => (
                  <div key={n.name} className="flex items-center gap-1.5">
                    <div className="rounded-lg border border-fog-border bg-fog-bg/80 px-2.5 py-1.5 text-center">
                      <div className="font-medium text-slate-100">{n.name}</div>
                      <div className="text-[10px] text-slate-400">{n.sub}</div>
                    </div>
                    {idx < flow.nodes.length - 1 && (
                      <span className="text-slate-600 font-semibold" aria-hidden="true">
                        →
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Live metadata grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="rounded-lg bg-fog-bg/60 border border-fog-border/60 p-2.5">
            <div className="text-slate-400">{copy.awsRegion}</div>
            <div className="text-slate-100 font-medium mt-0.5">{region}</div>
          </div>
          <div className="rounded-lg bg-fog-bg/60 border border-fog-border/60 p-2.5">
            <div className="text-slate-400">{copy.awsLatency}</div>
            <div className="text-slate-100 font-medium mt-0.5 tabular-nums">
              {latencyMs !== null ? `${latencyMs} ms` : "—"}
            </div>
          </div>
          <div className="rounded-lg bg-fog-bg/60 border border-fog-border/60 p-2.5">
            <div className="text-slate-400">{copy.awsAuth}</div>
            <div className="text-slate-100 font-medium mt-0.5">
              {statusLabel(tripAccessTokens)}
            </div>
          </div>
          <div className="rounded-lg bg-fog-bg/60 border border-fog-border/60 p-2.5">
            <div className="text-slate-400">{copy.awsValidation}</div>
            <div className="text-slate-100 font-medium mt-0.5">
              {statusLabel(providerDataValidation)}
            </div>
          </div>
          <div className="rounded-lg bg-fog-bg/60 border border-fog-border/60 p-2.5">
            <div className="text-slate-400">{copy.awsLive}</div>
            <div className="text-slate-100 font-medium mt-0.5">
              {statusLabel(liveConfigured)}
            </div>
          </div>
          <div className="rounded-lg bg-fog-bg/60 border border-fog-border/60 p-2.5">
            <div className="text-slate-400">{copy.awsTelegram}</div>
            <div className="text-slate-100 font-medium mt-0.5">
              {telegramStatus === "ready"
                ? copy.enabled
                : telegramStatus === "unavailable"
                  ? copy.unavailable
                  : copy.disabled}
            </div>
          </div>
          <div className="rounded-lg bg-fog-bg/60 border border-fog-border/60 p-2.5">
            <div className="text-slate-400">{copy.awsReplayTrains}</div>
            <div className="text-slate-100 font-medium mt-0.5 tabular-nums">
              {replayTrainCount || "—"}
            </div>
          </div>
          <div className="rounded-lg bg-fog-bg/60 border border-fog-border/60 p-2.5">
            <div className="text-slate-400">{copy.awsSnapshots}</div>
            <div className="text-slate-100 font-medium mt-0.5 tabular-nums">
              {typeof snapshotCount === "number" ? snapshotCount : "—"}
            </div>
          </div>
        </div>

        <p className="text-slate-500">{copy.awsNote}</p>
      </div>
    </details>
  );
}

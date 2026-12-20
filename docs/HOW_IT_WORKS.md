# How Fog Mode works

Fog Mode estimates whether you will make a **two-leg train connection** when running-status updates are **delayed or incomplete** (common in North India winter fog).

## Data flow

1. **Trip** (`leg1` + `leg2` + traveller profile + corridor stations) is stored in **DynamoDB** with a hash of a random trip access token. The browser retains the token and sends it only in the authorization header; active trips carry a sparse **`gsi1`** key (`gsi1pk = "ACTIVE"`) so EventBridge never scans historical or stopped trips.
2. **EventBridge** invokes `EvaluatorHandler` every minute (backed by **`EvaluatorDlq`** SQS dead-letter queue); the web UI can also evaluate on demand (`inFlightRef` prevents stale out-of-order responses).
3. A **provider** supplies delay, platform, cancellation, and report age per train (`replay` uses multi-corridor `data/replays/fog-day.json`; production `live` credentials come from AWS Secrets Manager, while memory-backed local development can use `RAILCORE_API_KEY`). Replay rejects trains without scenario data, and Live rejects responses missing valid delay or freshness fields; neither mode invents an on-time reading.
4. The **risk engine** combines scheduled gap (handling midnight wraparound), non-negative delays, transfer time (traveller needs and an optional traveler-confirmed base-time override), and **staleness uncertainty** into arrival/departure windows (`earliest`–`latest`) plus a current buffer estimate and worst-case/best-case transfer-buffer minutes. These are scenario bounds, not probabilities or calibrated forecasts.
5. **Alert policy** classifies the buffer range as `SAFE` / `WATCH` / `AT_RISK` / `MISSED` and applies **hysteresis** so noisy telemetry does not spam alerts, holds on stale readings, escalates immediately on train cancellation, and tracks `activeAlert` so gradual recovery (`AT_RISK → WATCH → SAFE`) still notifies once recovered.
6. Every evaluation persists a timestamped **`SNAP#`** item (7-day DynamoDB **TTL**) so reload renders the trajectory chart cleanly. On escalation, **SNS email** and **Telegram** fire; switching either from the web app or Telegram inline buttons calls `switchTripLeg2` against `timetable.json` and immediately re-evaluates.

## Replay clock

Each trip stores **`replayStartedAtMs`**, **`replaySpeed`** (`30×`, `60×`, or `120×`), and optional **`replayScenario`** (`fog_buildup`, `recovery`, or `cancellation`) in DynamoDB, so API calls and EventBridge share one deterministic timeline **per trip**. Cancellation replay targets the trip's selected first leg, including supported custom train numbers. The UI also includes a client-side **What-if sensitivity explorer**, **English / Hindi** toggle, and an in-app **AWS telemetry drawer** reading live metadata from `GET /health`.

Backup trains are ranked by timetable transfer margin. Their live delay and service-day status are not verified. Station transfer defaults are planning assumptions, not measured platform routes; the optional override should be used only when the traveler knows the actual transfer time.

## Why not Bedrock?

The current product does not have a labeled historical dataset to train or calibrate a model. Deterministic calculations with explicit freshness bounds and an auditable state machine avoid presenting unsupported probabilities and are straightforward to unit-test (`npm test` in `backend`).

## AI tools

AI coding tools used: **Cursor**, **Google Antigravity**, and **GitHub Copilot**. The author reviewed and verified the project. Pre-demo production checks live in [`DEPLOY_CHECKLIST.md`](DEPLOY_CHECKLIST.md) §F.

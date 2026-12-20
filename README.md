# Fog Mode

Winter connection guardian for two-leg train journeys in India's fog season. It estimates transfer-buffer ranges from reported delays, report freshness, and station transfer needs; escalates alerts with hysteresis; and ranks schedule-based backup trains. Overnight itineraries use separate service dates for each leg.

**Live demo:** https://fog-mode-winter-hacks-vvam11.amplify.app  
**API:** https://1i75nifyw2.execute-api.ap-south-1.amazonaws.com  

Pre-demo and submission verification: [`docs/DEPLOY_CHECKLIST.md`](docs/DEPLOY_CHECKLIST.md) (§F).

## Why Fog Mode

North India fog regularly turns tight hub transfers (Lucknow, Kanpur, Prayagraj → New Delhi → Chandigarh, Amritsar, Jaipur) into guesswork because train running updates lag by 15–60 minutes. Fog Mode refuses to collapse stale delay numbers into false certainty:
- **Interpretable transfer-buffer ranges** combining scheduled gap, delays, traveller transfer needs, and telemetry freshness bounds; no uncalibrated connection probabilities.
- **Hysteresis alert policy** preventing flip-flop spam while escalating immediately on train cancellation and recovering cleanly even through `AT_RISK → WATCH → SAFE`.
- **Three checked-schedule corridors + custom itinerary editor**, **Connection Overlap Timeline**, **DynamoDB `SNAP#` Risk History Chart**, **per-trip synthetic Fog Replay (`30× / 60× / 120×`, 3 scenarios: fog buildup, fog recovery, sudden cancellation)**, **interactive local What-if sensitivity explorer**, **English / Hindi (`EN / हिंदी`) UI toggle**, **in-app AWS telemetry drawer**, **optional Live RailCore mode**, and schedule-based train switching.
- Replay mode accepts only trains included in its synthetic scenario; unknown trains are rejected instead of being treated as on time. Live mode rejects incomplete delay/freshness responses.
- The replay delay frames are synthetic and deterministic, not historical or live delay observations. Buffer ranges are scenarios, not calibrated forecasts; station transfer times are planning assumptions, and backup estimates do not include live status or service-day verification. A traveler may optionally enter a personally confirmed base transfer time. Schedule sources and check date are listed in [`docs/DATA_SOURCES.md`](docs/DATA_SOURCES.md).

## Architecture

```mermaid
flowchart LR
  User["Passenger / Judge Browser"] -->|HTTPS| Amplify["AWS Amplify Hosting\n(React + Vite + Tailwind)"]
  Amplify -->|REST /api/*| APIGW["API Gateway HTTP API"]
  APIGW --> ApiLambda["Lambda: ApiHandler"]
  ApiLambda <--> DDB[("DynamoDB FogModeTable\nPK/SK + gsi1 sparse ACTIVE + 7d TTL")]
  EB["EventBridge\nEvery 1 minute"] -->|retry 2x + SQS EvaluatorDlq| EvalLambda["Lambda: EvaluatorHandler"]
  EvalLambda <--> DDB
  EvalLambda --> SNS["Amazon SNS Email"]
  EvalLambda --> TG["Telegram Bot API\n(+ Inline Switch Buttons)"]
  TG -->|POST /telegram/webhook| TgLambda["Lambda: TelegramWebhook"]
  TgLambda <--> DDB
```

- **Region:** `ap-south-1`
- **No Bedrock:** Deterministic risk math + explicit state machine so every estimate, alert, and backup recommendation is explainable and unit-tested.

## API endpoints

- `GET /health` — Service status, RailCore / Telegram readiness, `tripAccessTokens`, `providerDataValidation`, `replayScenarios`, and `region`
- `POST /trips` — Create monitored connection (`leg1`, `leg2`, `traveller`, `provider`, `replaySpeed`, optional `replayScenario`, optional `transferMinutesOverride`)
- `GET /trips/:tripId` — Fetch trip state (`Authorization: Bearer` required; `?tripId=` reload only works in the browser that stored the token)
- `GET /trips/:tripId/snapshots` — Last 30 `SNAP#` evaluation snapshots from DynamoDB
- `POST /trips/:tripId/evaluate` — Trigger immediate risk evaluation
- `POST /trips/:tripId/switch` — Switch `leg2` to a backup train from `timetable.json` and re-evaluate
- `POST /trips/:tripId/stop` — Deactivate monitoring (`monitoringActive = false`, removed from `gsi1`)
- `POST /replay/reset` — Reset per-trip fog replay clock
- `POST /telegram/webhook` — Fail-closed Telegram secret-header verification, tokenized `/start` binding, and chat-bound `sw:` callbacks

`POST /trips` returns a high-entropy trip access token once. The browser stores it locally and sends it as a bearer token for trip reads and mutations; DynamoDB stores only its SHA-256 hash, and public trip responses omit both the hash and Telegram chat ID. Telegram deep links include the same capability token to prevent linking a trip by ID alone. This is capability-based access, not user accounts; clearing browser storage means the trip cannot be reopened from that browser.

## Local dev

Terminal 1:

```bash
cd backend
npm install
npm test
npm run dev:local
```

Terminal 2:

```bash
cd web
npm install
npm run dev
```

Open http://localhost:5173 — Vite proxies `/api` to port `8787`.

## AWS backend (CDK)

```bash
aws login
cd infra
npm install
npm run build
npx cdk deploy -c alertEmail=you@example.com
```

Optional secret ARNs (Telegram / RailCore):

```bash
npx cdk deploy -c alertEmail=you@example.com -c telegramSecretArn=arn:aws:secretsmanager:ap-south-1:ACCOUNT_ID:TELEGRAM_SECRET_ARN -c railcoreSecretArn=arn:aws:secretsmanager:ap-south-1:ACCOUNT_ID:RAILCORE_SECRET_ARN
```

Do not pass bot tokens, webhook secrets, or RailCore keys through CDK context, shell history, stack outputs, or URLs. Store Telegram credentials as a JSON secret with `botToken`, `webhookSecret`, and optional `botUsername` fields; store the RailCore key as a separate JSON secret with an `apiKey` field. Pass only their ARNs as `telegramSecretArn` and `railcoreSecretArn`. Both integrations stay disabled when their secret ARN is omitted. Confirm the SNS subscription email. Use the plain **TelegramWebhookUrl** stack output and register it with Telegram using `scripts/set-telegram-webhook.ps1`; Telegram sends the secret in `X-Telegram-Bot-Api-Secret-Token`.

Amplify env: `VITE_API_URL` = CDK **ApiUrl** (no trailing slash).

## Telegram (1-tap linking)

1. Once the Secrets Manager secret and webhook are configured, tap **Start monitoring**, then use the generated private Telegram deep link. It includes a trip capability token so a trip ID alone cannot bind someone else's alerts.
2. When risk escalates (`WATCH` / `AT_RISK` / `MISSED`), Telegram sends alternative trains with inline **Switch** buttons that update `leg2` directly in DynamoDB and reply with the updated estimate.

Telegram is optional. Do not re-enable a bot credential that has appeared in a transcript; rotate it first, then store the replacement only in Secrets Manager.

## Hackathon & AI tools

WeMakeDevs AWS Winter Hacks 2026 · Team **Think Loop** · Visshva R (solo)
AI tools used in development: **Cursor**, **Google Antigravity**, and **GitHub Copilot** (used for scaffolding, architecture review, risk/policy hardening, tests, and documentation).

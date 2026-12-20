# Deploy checklist (do in order)

**Production baseline (v2):** GitHub `main` through commit `c0ff160` · API `https://1i75nifyw2.execute-api.ap-south-1.amazonaws.com` · Amplify **https://fog-mode-winter-hacks-vvam11.amplify.app** · region `ap-south-1`.

Re-verify section **F** after any new push or `cdk deploy`. The Antigravity audit HTML (`fogmode_hackathon_audit.html`) includes **historical** pre-v2 scores; treat **this file** and [`SUBMISSION_PACK.md`](SUBMISSION_PACK.md) as the current submission truth.

## A. Local demo

1. Terminal 1: `cd backend` → `npm test` → `npm run dev:local`
2. Terminal 2: `cd web` → `npm run dev`
3. Open http://localhost:5173 → choose a corridor preset → **Start monitoring** → watch the Connection Overlap Timeline, Risk History chart, and backup train switching.

## B. AWS CLI verification

```powershell
aws login
aws sts get-caller-identity
```

Confirm account ID (`ap-south-1`).

## C. CDK deploy and secrets (after the frontend update)

**Deploy order:** push frontend (section **D**) → wait for Amplify green → then backend CDK. Never ship the new token-protected API while the old Amplify bundle is still live.

Until `GET /health` reports `"tripAccessTokens": true` and `"providerDataValidation": true`, the frontend **blocks** trip creation so it cannot create trips the API cannot protect or evaluate safely.

**Minimum deploy (replay demo + SNS, no Telegram/Live):**

```powershell
cd infra
npm run build
npx cdk deploy --require-approval never -c alertEmail=YOUR_EMAIL@gmail.com
```

Always pass `-c alertEmail=...` on every deploy so the SNS subscription is not dropped.

Never pass a bot token or webhook secret as CDK context, a Lambda environment value, a URL query parameter, or a stack output. Store a JSON secret in AWS Secrets Manager with these fields:

```json
{
  "botToken": "<rotated Telegram bot token>",
  "webhookSecret": "<random 1-256 character Telegram secret token>",
  "botUsername": "<bot username without @>"
}
```

Use the secret ARN as non-secret configuration. **Telegram is optional** for the hackathon demo; omit `telegramSecretArn` and the webhook/Telegram UI stay disabled (`telegramStatus: "disabled"` on `/health`).

For Live RailCore, use a separate Secrets Manager JSON secret containing an `apiKey` field and pass only its ARN as `railcoreSecretArn`. Omit the ARN to keep Live mode disabled.

**Full deploy (optional integrations):**

```powershell
npx cdk deploy --require-approval never `
  -c alertEmail=YOUR_EMAIL@gmail.com `
  -c telegramSecretArn=arn:aws:secretsmanager:ap-south-1:ACCOUNT_ID:secret:... `
  -c railcoreSecretArn=arn:aws:secretsmanager:ap-south-1:ACCOUNT_ID:secret:...
```

Optional non-secret configuration:

- `-c telegramBotUsername=fog_mode_bot`

Confirm the SNS email subscription if newly added. The **TelegramWebhookUrl** stack output is a plain URL and contains no credentials.

## D. Amplify Hosting (frontend, deploy first)

Live app: **https://fog-mode-winter-hacks-vvam11.amplify.app**

1. Push latest reviewed commits in `Project` to GitHub (`git push`).
2. Amplify uses `amplify.yml` (`web` build with `tsc -b && vite build`).
3. Ensure env var `VITE_API_URL` = CDK **ApiUrl** (no trailing slash). `amplify.yml` falls back to the same API host if unset.
4. Verify Amplify auto-build finishes green.
5. **During a v2 rollout only:** if the new frontend is live but the API is still old, expect the API-update block message instead of trip creation. After section **C**, trips must create normally.

## E. Optional Telegram webhook

Skip this section for the submission demo if Telegram stays disabled.

Rotate any bot token that appeared in a transcript before enabling this integration. Load the rotated token and webhook secret from Secrets Manager into the current PowerShell process without writing them to source files or command history. Register Telegram's secret header (the secret is sent in the request body to Telegram, not appended to the webhook URL):

```powershell
cd scripts
.\set-telegram-webhook.ps1 -BotToken $env:TELEGRAM_BOT_TOKEN -Secret $env:TELEGRAM_WEBHOOK_SECRET -ApiUrl "https://1i75nifyw2.execute-api.ap-south-1.amazonaws.com"
```

Then verify `GET /health` reports `telegramConfigured: true`; only then use the Telegram deep link and callback switch.

## F. Verify the deployed release

### F.1 API health (required)

```powershell
curl.exe -s https://1i75nifyw2.execute-api.ap-south-1.amazonaws.com/health
```

Expect at least:

```json
{
  "ok": true,
  "service": "fogmode",
  "tripAccessTokens": true,
  "providerDataValidation": true,
  "liveConfigured": false,
  "telegramConfigured": false,
  "telegramStatus": "disabled"
}
```

`liveConfigured` / `telegramConfigured` may be `true` only after RailCore / Secrets Manager are wired.
Confirm `replayTrainNumbers` is present; these are the only trains the synthetic replay can evaluate. `providerDataValidation: true` confirms the API rejects unsupported replay trains and incomplete Live readings.

### F.2 Amplify UI (required)

Open **https://fog-mode-winter-hacks-vvam11.amplify.app** (signed-out or incognito is fine for a cold load).

Confirm:

- Three **corridor presets** (including Prayagraj → New Delhi → Chandigarh).
- **Connection overlap** timeline and **risk history** after **Start monitoring**.
- **Fog Replay** speed **30× / 60× / 120×**; Live remains disabled when `liveConfigured` is false.
- A custom train outside the displayed replay coverage is rejected before a trip is created.
- **Stop monitoring** clears the active trip UI.

The shipped JS bundle name changes per build (e.g. `index-DN1as05E.js`); presence of preset/timeline copy matters more than the hash.

### F.3 Trip access tokens and `?tripId=` (required)

Trips are **private to the browser that created them**:

1. `POST /trips` returns `accessToken` once; the app stores it in `localStorage` (`fogmode:trip-access:<tripId>`).
2. The address bar may show `?tripId=<uuid>` for reload convenience, but **the token is not in the URL**.
3. Copying only the URL into another browser or incognito **cannot** load the trip (no bearer token).
4. API returns **401** for trip reads/mutations without `Authorization: Bearer <token>`.

Quick API smoke (optional; uses [`scripts/smoke-pryj-trip.json`](../scripts/smoke-pryj-trip.json)):

```powershell
$base = "https://1i75nifyw2.execute-api.ap-south-1.amazonaws.com"
$create = curl.exe -s -X POST "$base/trips" -H "Content-Type: application/json" --data-binary "@scripts/smoke-pryj-trip.json" | ConvertFrom-Json
$id = $create.trip.tripId
$token = $create.accessToken
curl.exe -s -o NUL -w "GET no token: %{http_code}`n" "$base/trips/$id"
curl.exe -s -o NUL -w "GET with token: %{http_code}`n" -H "Authorization: Bearer $token" "$base/trips/$id"
curl.exe -s -X POST -H "Authorization: Bearer $token" "$base/trips/$id/stop" | Out-Null
```

Expect **401** then **200**, then stop succeeds.

### F.4 End-to-end replay (required before recording)

1. Prayagraj corridor · **120×** replay · say **synthetic replay** aloud.
2. Wait until connection state moves off **SAFE** (roughly 45–75 s with ~8 s UI polling).
3. **Switch** to a timetable backup train; confirm buffer / itinerary update.
4. **Stop monitoring**; optionally confirm DynamoDB `fogmode` has `SNAP#` items for the trip (console only—no secrets on camera).

SNS email is optional proof if the subscription is **Confirmed** in the SNS console.

## G. Submission checklist

- [ ] ≤ 3 min YouTube video (public or unlisted, test in incognito/signed-out browser)
- [ ] GitHub repo public with commits during Dec 17–20 hackathon window
- [ ] `README.md` + submission writeup disclose **Cursor**, **Google Antigravity**, and **GitHub Copilot**
- [ ] AWS Builder Center student profile verified (`ap-south-1` live links tested)
- [ ] Section **F** smoke checks pass on the same commit/tag you submit
- [ ] Follow the factual writeup and demo plan in [`SUBMISSION_PACK.md`](SUBMISSION_PACK.md)
- [ ] Telegram **not required** for the recorded demo; mention optional SNS / disabled Telegram only if asked
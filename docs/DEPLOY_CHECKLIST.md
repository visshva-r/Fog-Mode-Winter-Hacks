# Deploy checklist (do in order)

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

For the capability-token rollout, deploy the frontend in section D first. Until this API reports `"tripAccessTokens": true`, the updated frontend blocks trip creation and does not create inaccessible trips. Then deploy this backend update; never leave the old frontend pointed at the new token-protected API.

Never pass a bot token or webhook secret as CDK context, a Lambda environment value, a URL query parameter, or a stack output. Store a JSON secret in AWS Secrets Manager with these fields:

```json
{
  "botToken": "<rotated Telegram bot token>",
  "webhookSecret": "<random 1-256 character Telegram secret token>",
  "botUsername": "<bot username without @>"
}
```

Use the secret ARN as non-secret configuration. If Telegram is not needed, omit it; the webhook and Telegram UI remain disabled.

For Live RailCore, use a separate Secrets Manager JSON secret containing an `apiKey` field and pass only its ARN as `railcoreSecretArn`. Omit the ARN to keep Live mode disabled.

```powershell
cd infra
npm run build
npx cdk deploy -c alertEmail=YOUR_EMAIL@gmail.com -c telegramSecretArn=arn:aws:secretsmanager:ap-south-1:ACCOUNT_ID:TELEGRAM_SECRET_ARN -c railcoreSecretArn=arn:aws:secretsmanager:ap-south-1:ACCOUNT_ID:RAILCORE_SECRET_ARN
```

Optional non-secret configuration:
- `-c telegramBotUsername=fog_mode_bot`

Confirm the SNS email subscription if newly added. The **TelegramWebhookUrl** output is a plain URL and contains no credentials.

## D. Amplify Hosting (frontend, deploy first)

Live app: **https://fog-mode-winter-hacks-vvam11.amplify.app**

1. Push latest reviewed commits in `Project` to GitHub (`git push`).
2. Amplify uses `amplify.yml` (`web` build with `tsc -b && vite build`).
3. Ensure env var `VITE_API_URL` = CDK **ApiUrl** (no trailing slash).
4. Verify Amplify auto-build finishes green.
5. Before the backend deployment, confirm the frontend displays the API-update message instead of creating a trip.

## E. Optional Telegram webhook

Rotate any bot token that appeared in a transcript before enabling this integration. Load the rotated token and webhook secret from Secrets Manager into the current PowerShell process without writing them to source files or command history. Register Telegram's secret header (the secret is sent in the request body to Telegram, not appended to the webhook URL):

```powershell
cd scripts
.\set-telegram-webhook.ps1 -BotToken $env:TELEGRAM_BOT_TOKEN -Secret $env:TELEGRAM_WEBHOOK_SECRET -ApiUrl "https://YOUR_API_ID.execute-api.ap-south-1.amazonaws.com"
```

Then verify `GET /health` reports `telegramConfigured: true`; only then use the Telegram deep link and callback switch.

## F. Verify the deployed release

1. Confirm the frontend build from section D is live.
2. Verify both Amplify aliases show the route editor, date-aware schedules, risk timeline, synthetic replay disclosure, and backup trains.
3. Check `GET /health` on the deployed API and confirm `"tripAccessTokens": true` and the fields match the server configuration.
4. Run one disposable replay trip end-to-end, inspect its DynamoDB snapshot and EventBridge/Lambda path, then stop monitoring. Do not use a real passenger trip for the recording.

## G. Submission checklist

- [ ] ≤ 3 min YouTube video (public or unlisted, test in incognito/signed-out browser)
- [ ] GitHub repo public with commits during Dec 17–20 hackathon window
- [ ] `README.md` + submission writeup disclose **Cursor** and **Google Antigravity**
- [ ] AWS Builder Center student profile verified (`ap-south-1` live links tested)
- [ ] Follow the factual writeup and demo plan in [`SUBMISSION_PACK.md`](SUBMISSION_PACK.md)

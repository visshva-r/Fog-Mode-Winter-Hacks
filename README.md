# Fog Mode

Winter connection guardian for two-leg train journeys in India's fog season. Estimates whether you will make your connection under patchy running-status updates, alerts only when risk escalates, and suggests the next workable train.

**Live demo:** https://fog-mode-winter-hacks-vvam11.amplify.app  
**API:** https://1i75nifyw2.execute-api.ap-south-1.amazonaws.com

## Stack

- **AWS:** API Gateway (HTTP), Lambda, DynamoDB, EventBridge, SNS, Amplify Hosting
- **Region:** `ap-south-1`
- **Alerts:** SNS email + Telegram (inline “switch train” buttons)
- **No Bedrock** — deterministic risk engine + replay (and optional live rail API)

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

Open http://localhost:5173 — Vite proxies `/api` to port 8787.

## AWS backend (CDK)

```bash
aws login
cd infra
npm install
npm run build
npx cdk deploy -c alertEmail=you@example.com -c telegramBotToken=YOUR_BOT_TOKEN
```

Confirm the SNS subscription email. Copy **TelegramWebhookUrl** from stack outputs, then register it with Telegram (or use `scripts/set-telegram-webhook.ps1`).

Amplify env: `VITE_API_URL` = CDK **ApiUrl** (no trailing slash).

## Telegram (2 minutes)

1. [@BotFather](https://t.me/BotFather) → `/newbot` → copy token.
2. Redeploy CDK with `-c telegramBotToken=...` **or** set `TELEGRAM_BOT_TOKEN` on **ApiHandler**, **EvaluatorHandler**, and **TelegramWebhook** in Lambda console.
3. Set webhook (PowerShell):

```powershell
cd scripts
.\set-telegram-webhook.ps1 -BotToken "YOUR_TOKEN"
```

4. Message your bot **`/start`** — it replies with your **chat id**.
5. Paste chat id on the live app → **Start monitoring**.

When connection risk escalates (WATCH / AT_RISK), you get SNS email and a Telegram message with alternative trains.

## Hackathon

WeMakeDevs Winter Hacks 2026 · Team **Think Loop** · Visshva R (solo)
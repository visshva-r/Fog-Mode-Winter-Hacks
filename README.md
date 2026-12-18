# Fog Mode

Winter connection guardian for two-leg train journeys in India's fog season. Estimates whether you will make your connection under patchy running-status updates, alerts only when risk escalates, and suggests the next workable train.

## Stack (planned)

- **AWS:** API Gateway, Lambda, DynamoDB, EventBridge Scheduler, SNS, Amplify Hosting
- **Region:** `ap-south-1`
- **No Bedrock** (deterministic risk engine + optional live rail API)

## Local dev (offline / train)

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

Open http://localhost:5173 — the UI proxies API calls to port 8787.

API: `POST /trips`, `POST /trips/:id/evaluate`, `POST /replay/reset`

## AWS deploy (when online + logged in)

```bash
aws login
aws sts get-caller-identity
cd infra
npm install
npx cdk bootstrap aws://ACCOUNT_ID/ap-south-1
# optional: pass alert email for SNS
npx cdk deploy -c alertEmail=you@example.com
```

Set Lambda env for production: `TELEGRAM_BOT_TOKEN`, `RAILCORE_API_KEY` (Console or CDK follow-up).

Host the `web/dist` folder on **Amplify Hosting** (connect GitHub repo, build command `cd web && npm run build`).

## Hackathon

WeMakeDevs Winter Hacks 2026 · Team **Think Loop** · Visshva R (solo)
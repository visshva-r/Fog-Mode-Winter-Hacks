# Deploy checklist (do in order)

## A. Local demo (now)

1. Terminal 1: `cd backend` → `npm run dev:local`
2. Terminal 2: `cd web` → `npm run dev`
3. Open http://localhost:5173 → Start monitoring → watch % change over ~1–2 min

## B. AWS CLI (you must do in terminal)

```powershell
aws login
aws sts get-caller-identity
```

Copy **Account** id from output.

## C. CDK deploy

```powershell
cd infra
npm run build
npx cdk bootstrap aws://YOUR_ACCOUNT_ID/ap-south-1
npx cdk deploy -c alertEmail=YOUR_EMAIL@gmail.com
```

Confirm SNS email subscription in inbox.

Note **ApiUrl** from stack output.

## D. Amplify Hosting (frontend)

1. Push `Project` to public GitHub (repo created Dec 17+).
2. Amplify Console → Host web app → connect repo.
3. Monorepo app root: `web` (or use root `amplify.yml` in repo).
4. Environment variable: `VITE_API_URL` = CDK **ApiUrl** (no trailing slash).
5. Redeploy.

## E. Telegram (demo wow)

1. BotFather → new bot → copy token.
2. Lambda **TelegramWebhook** + **ApiHandler** env: `TELEGRAM_BOT_TOKEN` (Console).
3. Message your bot `/start` → note `chat_id` from webhook logs or getUpdates.
4. Create trip with `telegramChatId` in API body (UI field can be added next).

## F. Before submit (Sun)

- [ ] 3 min YouTube demo (replay + phone Telegram + AWS console)
- [ ] README + writeup (list Cursor as AI tool)
- [ ] Builder Center student verified
- [ ] Submit form: repo, video, writeup
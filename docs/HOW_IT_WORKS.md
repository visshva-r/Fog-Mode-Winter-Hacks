# How Fog Mode works (for judges and interviews)

1. You plan two train legs that share a transfer station (example: Lucknow → New Delhi → Chandigarh).
2. Every minute, **EventBridge** triggers an **evaluator Lambda** that fetches running status for both trains (live API or deterministic fog replay).
3. The **risk engine** estimates the chance you make the connection: both trains can be delayed, transfer time depends on platform and your profile, and stale reports widen uncertainty.
4. An **alert policy** uses SAFE / WATCH / AT_RISK / MISSED with hysteresis so you are not spammed on one noisy reading.
5. When risk escalates, **SNS** fans out to email and a **Telegram** notifier; you can tap "switch train" on Telegram, which hits the API webhook and updates the trip in **DynamoDB**.
6. The web app reads the same API so phone and browser stay in sync.

Fill this in your own words before submit.
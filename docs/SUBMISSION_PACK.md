# Submission writeup draft and demo plan

Use this as a factual draft. Before submission, verify the linked deployment matches this repository, confirm the AWS-backed path is healthy, and update any changed service or credential status.

## Short writeup draft

Winter fog can turn a two-train journey into a stressful guess: running updates arrive late, transfer walks take different amounts of time, and a missed connection can strand a passenger. Fog Mode compares a current transfer-buffer estimate with best-case and worst-case scenarios using both reported delays, report freshness, station transfer assumptions, and traveller needs. It shows an arrival/departure uncertainty timeline, avoids noisy alerts with hysteresis, and ranks schedule-based backup trains by transfer margin.

The React app is hosted on AWS Amplify. API Gateway routes requests to AWS Lambda; Lambda evaluates trips and stores trip state plus buffer snapshots in DynamoDB. EventBridge runs scheduled evaluations, and SNS can send alerts. The optional RailCore adapter supports live running-status requests when configured. The Fog Replay is deterministic synthetic data for repeatable demonstrations, not historical railway evidence. Buffer ranges are scenarios, not calibrated forecasts; station transfer times are planning assumptions, and backup trains have no live delay or service-day verification.

AI coding tools used: Cursor, Google Antigravity, and GitHub Copilot.

## Three-minute demo plan

**Speak + click script (PDF):** [`DEMO_SCRIPT.pdf`](DEMO_SCRIPT.pdf) · editable sources [`DEMO_SCRIPT.md`](DEMO_SCRIPT.md) / [`DEMO_SCRIPT.html`](DEMO_SCRIPT.html)

Keep the final recording under three minutes. Use the replay provider unless live provider readiness and the chosen service date have been confirmed. Do not expose credentials, AWS account identifiers, or subscriber contact details.

| Time | Show |
|---|---|
| 0:00–0:20 | State the fog-delay problem, target passenger, and the decision Fog Mode helps make. |
| 0:20–0:40 | Select the Prayagraj–New Delhi–Chandigarh sample; point out the 25-minute connection and the next-day leg. Say plainly that replay delay values are synthetic. |
| 0:40–1:35 | Start a fresh replay at 120×; show report age, expected buffer and freshness-based range, uncertainty windows, and the state change as the first train falls behind. |
| 1:35–2:05 | Compare schedule-based alternatives, explain the timetable-only transfer margin and its limitations, and switch to a viable later train. Show the updated itinerary and buffer snapshot. |
| 2:05–2:35 | Show the deployed AWS flow: Amplify page, API Gateway/Lambda request, DynamoDB trip/snapshot records, EventBridge schedule, and SNS path. Show no secrets or personal data. |
| 2:35–2:55 | State the key limitation: scenario estimates, synthetic replay, assumed transfer times, and date-specific timetable verification. Close with the user impact. |

## Final capture checklist

- The deployed UI and API both match the final public commit (`main`, v2 buffer/tokens release).
- `GET /health` on the production API includes `"tripAccessTokens": true` (see [`DEPLOY_CHECKLIST.md`](DEPLOY_CHECKLIST.md) §F.1).
- Amplify **vvam11** shows corridor presets, connection overlap timeline, and risk history (§F.2).
- Trip `?tripId=` reload works only in the browser that created the trip; copying the URL alone is not enough (§F.3).
- The replay reaches the intended alert state within the recording window; rehearse at **120×** before capture.
- The demo shows at least one actual AWS-backed request and resulting stored snapshot, not only an architecture diagram.
- Telegram is **not** required in the video; SNS + DynamoDB + EventBridge proof is sufficient if Telegram is disabled.
- The YouTube link is public or unlisted, opens signed-out, and is shorter than three minutes.
- The public repository and submitted writeup disclose Cursor, Google Antigravity, and GitHub Copilot.
- Student enrollment is verified in AWS Builder Center and registration/graduation details meet the event terms.

# How Fog Mode works

Fog Mode estimates whether you will make a **two-leg train connection** when running-status updates are **delayed or incomplete** (common in North India winter fog).

## Data flow

1. **Trip** (leg1 + leg2 + traveller profile) is stored in **DynamoDB**.
2. **EventBridge** invokes the evaluator Lambda every minute; the web UI can also call **evaluate** on demand.
3. A **provider** supplies delay + report age per train (`replay` uses a timed fog scenario; `live` uses an external API when configured).
4. The **risk engine** combines scheduled gap, delays, transfer time (luggage/elderly/platform unknown), and **staleness** into an arrival/departure window and a **connection probability**.
5. **Alert policy** applies **hysteresis** (WATCH / AT_RISK / MISSED) so we do not spam on one noisy reading.
6. On escalation, **SNS email** and **Telegram** (with switch-train buttons) fire. Switching updates leg2 from **timetable.json** in DynamoDB.

## Replay clock

Each trip stores **`replayStartedAtMs`** in DynamoDB, so API and EventBridge share one fog timeline **per trip** (new “Start monitoring” does not reset other trips).

## Why not Bedrock?

Connection risk needs **repeatable math**, staleness rules, and auditability. A small deterministic model plus explicit state machine is easier to test (`npm test` in `backend`) and to explain in a demo.

## AI tools

Architecture and implementation were built with **Cursor** (Composer / agent mode); this document is in the author’s own words for submission.
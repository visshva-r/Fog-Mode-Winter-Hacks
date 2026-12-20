# Timetable sources and replay boundaries

Schedule values below were checked on 2026-12-18 against public timetable pages. Those pages are third-party references, not a guarantee of current operations. Confirm the selected date, station, and service day with the official National Train Enquiry System before travelling or recording a live-mode demo.

## Preloaded connections

| Connection | Train | Checked schedule |
|---|---|---|
| Kanpur Central → New Delhi | 12303 Poorva Express | CNB 00:07 → NDLS 06:05 |
| New Delhi → Amritsar | 12029 Swarn Shatabdi | NDLS 07:20 → ASR 13:30 |
| Prayagraj → New Delhi | 12417 Prayagraj Express | PRYJ 22:10 → NDLS 07:15 (+1 day) |
| New Delhi → Chandigarh | 12011 Kalka Shatabdi | NDLS 07:40 → CDG 10:59 |
| Lucknow → New Delhi | 12419 Gomti Express | LKO 05:45 → NDLS 15:00 |
| New Delhi → Chandigarh | 12045 Chandigarh Shatabdi | NDLS 19:15 → CDG 22:35 |

The 12303 sample is listed as running on Sunday, Tuesday, Wednesday, and Saturday by the referenced schedule. Service days and timetables can change; replay mode does not enforce operating days.

## Transfer-time assumptions

The station transfer values in `backend/data/stations.json` are planning assumptions, not measured walking times or platform-to-platform route data. When matching arrival and departure platforms are not both confirmed, the risk engine uses the station's `worstCaseTransferMinutes`; heavy luggage adds 4 minutes and travelling with elderly people or children adds 6 minutes. A traveler may optionally enter a personally confirmed base transfer time (1–180 minutes); traveller-needs add-ons still apply. The modelled range is not calibrated against passenger observations or historical connection outcomes, so verify station layouts and actual platforms before relying on it for travel.

## Backup timetable entries

| Train | Route | Checked schedule |
|---|---|---|
| 12057 Una Himachal Jan Shatabdi | NDLS → CDG | 14:35 → 18:47 |
| 12005 Kalka Shatabdi | NDLS → CDG | 17:15 → 20:30 |
| 12045 Chandigarh Shatabdi | NDLS → CDG | 19:15 → 22:35 |
| 12011 Kalka Shatabdi | NDLS → CDG | 07:40 → 10:59 |
| 12497 Shane Punjab Express | NDLS → ASR | 06:40 → 14:15 |
| 12029 Swarn Shatabdi | NDLS → ASR | 07:20 → 13:30 |
| 22487 Vande Bharat Express | NDLS → ASR | 15:15 → 20:45 |
| 12015 Ajmer Shatabdi | NDLS → JP | 06:10 → 10:40 |

## References

- [12303 Poorva Express](https://indiarailinfo.com/train/-train-poorva-express-via-patna-12303/1253/452/664)
- [12417 Prayagraj Express](https://www.ixigo.com/trains/12417)
- [12419 Gomti Express](https://www.ixigo.com/trains/12419)
- [12011 Kalka Shatabdi](https://railtc.in/train/12011-time-table)
- [12029 Swarn Shatabdi](https://www.ixigo.com/trains/12029)
- [12045 Chandigarh Shatabdi](https://www.ixigo.com/trains/12045)
- [12057 Jan Shatabdi](https://indiarailinfo.com/train/timetable/new-delhi-daulatpur-chowk-jan-shatabdi-express-12057/827/664/1440)
- [12005 Kalka Shatabdi](https://indiarailinfo.com/train/timetable/new-delhi-kalka-shatabdi-express-12005/1522/664/1440)
- [12497 Shane Punjab Express](https://www.ixigo.com/trains/12497)
- [22487 Vande Bharat Express](https://www.ixigo.com/by-train-rail/new-delhi-to-amritsar-by-train)
- [12015 Ajmer Shatabdi](https://railtc.in/train/12015-time-table)

## Replay data

`backend/data/replays/fog-day.json` is a synthetic, deterministic delay trajectory designed to exercise staleness, escalation, recovery, and backup selection. It is not a historical dataset, a forecast, or a representation of a real train run. Buffer ranges are freshness-based scenarios, not probabilities or calibrated forecasts. Backup train ranking uses timetable schedules only; live delays and operating-day validity are not checked.

Replay mode supports only the train numbers present in every selected replay frame: `12303`, `12005`, `12011`, `12015`, `12029`, `12045`, `12057`, `12417`, `12419`, `12497`, and `22487`. Unsupported trains are rejected before trip creation; the provider never substitutes an invented on-time reading. Live mode also fails evaluation when RailCore omits a valid delay or freshness age.

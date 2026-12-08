# Regression Test 001 — MediaPackage ingest authorization

| Field | Result |
| --- | --- |
| Date | December 8, 2026 |
| Scope | Approved temporary deny of MediaPackage ingest for the lab MediaLive role on its exact channel |
| AWS infrastructure recovery | Verified |
| Automatic browser playback recovery | Failed in the original browser session |
| Disposition | Known player limitation. Fix deferred for the portfolio scope freeze. |

## Baseline and impact

MediaLive stayed running, all five alarms were initially `OK`, and CloudFront served both video renditions and shared audio with advancing media sequences. During the deny, source frame rate stayed near 30 fps with zero fill. Three complete fault minutes recorded 44, 67, and 68 MediaLive output 4xx errors. MediaPackage ingest fell and later had missing byte datapoints. CloudFront still returned HTTP 200 for playlists whose sequence numbers stopped advancing. [Detailed test evidence](../test-results.md#phase-6c-regression-test-001--mediapackage-ingest-authorization)

![CloudWatch baseline showing MediaLive input settling near 30 fps, zero output errors, and steady CMAF ingest](../screenshots/phase6-healthy-cloudwatch-baseline.webp.png)

*Phase 6 baseline. MediaLive settled near 30 fps with zero fill and zero output delivery errors in the steady portion of the capture. MediaPackage continued receiving CMAF ingest.*

![Phase 6 player baseline showing Auto at 1280 by 720 with 24.1 seconds buffered and no rebuffers or reconnects](../screenshots/phase6-healthy-player-baseline.webp.png)

*Before the ingest fault, the player reported 1280 × 720 in Auto, with 24.1 seconds buffered, zero rebuffers, and zero reconnect attempts.*

![CloudWatch dashboard during Regression Test 001 showing rising MediaLive output 4xx errors and falling MediaPackage ingest and egress](../screenshots/phase6-regression-001-cloudwatch-failure.webp.png)

*Regression Test 001 during the ingest deny. MediaLive output 4xx errors rose as MediaPackage ingest and egress bytes dropped. CloudFront viewer 4xx and 5xx remained at zero in the visible fault window.*

## Recovery and verification

| Event | UTC | Eastern time |
| --- | --- | --- |
| Independent rollback guard armed | 15:32:12.856 | 10:32:12.856 EST |
| Temporary deny submitted | 15:32:31.800 | 10:32:31.800 EST |
| MediaLive output-error alarm entered `ALARM` | 15:35:05.132 | 10:35:05.132 EST |
| Primary rollback began | 15:36:11.800 | 10:36:11.800 EST |
| Primary confirmed the deny absent | 15:36:14.816 | 10:36:14.816 EST |
| Independent guard confirmed the deny absent | 15:36:17.695 | 10:36:17.695 EST |
| Both video renditions and shared audio observed advancing again | 15:38:53.715 | 10:38:53.715 EST |
| Advancing playlists, HTTP 200 segments, and original policies verified | 15:39:35.182 | 10:39:35.182 EST |
| MediaLive output-error alarm returned to `OK` | 15:42:05.131 | 10:42:05.131 EST |

The primary read-back confirmed policy removal in 223.016 seconds, within the five-minute deadline. IAM trust, inline and attached IAM policies, and MediaPackage ingest and origin policies matched their backups. MediaPackage ingest recovered, all five alarms were `OK` at closeout, and Terraform reported zero drift. The recorded media recovery times are probe observations. The exact instant delivery returned falls between probes.

## Failed browser acceptance and known limitation

The already-playing browser tab failed to resume automatically after AWS restored delivery. The operator observed the following state. The snapshot’s timestamp and preceding browser event sequence are unavailable.

```text
paused: true
ended: true
currentTime: 52.010666
duration: 52.010666
readyState: 4
networkState: 2
error: undefined
```

A loopback Chromium diagnostic using the unmodified player and pinned HLS.js explicitly ended a live MediaSource. Chromium emitted a trusted `pause` followed by `ended`. The pause handler cleared stored playback intent, and the watchdog skipped the ended media element. After the MediaSource reopened and gained about 16 seconds of buffered media, the playhead remained fixed and the player made zero automatic reconnects during the 15.5-second observation. The original session's end-of-stream trigger remains unconfirmed.

The browser can remain paused after an unexpected end-of-stream during live playback even when delivery has recovered. The release preserves this limitation. The earlier local HTTP failure and frozen-playlist tests exercise different recovery paths. [Browser diagnostic and test coverage](../test-results.md#browser-acceptance-failed)

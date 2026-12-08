# Incident 001 — OBS input signal loss

| Field | Value |
| --- | --- |
| Start and end (UTC) | Operator timestamps unavailable. Historical evidence below covers December 7, 2026. |
| Operator and approval reference | Phase 5 lab exercise. The retained evidence does not include an injection or rollback log. |
| Exercise or unplanned incident | OBS input signal loss exercise, reconstructed from Phase 5 records. |
| Expected live session and affected stage | OBS RTMP source into single-pipeline MediaLive. |
| Viewer impact | Playback and HLS media sequence were not captured for this exercise. |
| Status | Historical telemetry confirms source loss and one recovery. Attribution to the exercise and end-to-end recovery remain unverified. |

## Baseline and scope

The existing procedure stops OBS publishing while keeping MediaLive running and restores publishing from the same OBS profile. The two-of-three input alarm watches the one-minute maximum of `FillMsec` for pipeline `0` at the Phase 5 threshold of 1,000 ms. At 15:19 and 15:20 UTC the source registered about 30 fps, fill was 0 ms, and MediaPackage reported more than 23 MB of ingest per minute. [Exercise procedure](../runbooks/incident-response.md#1-obs-signal-loss)

## Timeline and evidence

CloudWatch source frame rate and fill are one-minute maxima from `AWS/MediaLive`. Ingest is the one-minute sum of `AWS/MediaPackage` `IngressBytes`. Minute timestamps label metric buckets. Alarm timestamps come from CloudWatch alarm history.

| UTC time | Action or observation | Signal or sanitized evidence |
| --- | --- | --- |
| 15:21 | Source disruption begins in telemetry | Fill reached 42,633 ms. The frame-rate maximum was still about 30 fps. Ingest fell to 9,077,587 bytes. |
| 15:22–15:31 | Sustained input loss | Each bucket had a maximum of 0 fps and 60,000 ms fill. Ingest continued at approximately 1.28 MB per minute. |
| 15:23:31.376 | Input alarm transitioned from `OK` to `ALARM` | CloudWatch alarm history. |
| 15:32–15:33 | Source and ingest recover in telemetry | At 15:32, source rate peaked at 30.327 fps and ingest recovered to 22,583,129 bytes while fill still reached 60,000 ms. At 15:33, fill was 0 ms and ingest reached 23,378,787 bytes. |
| 15:35:31.375 | Input alarm transitioned from `ALARM` to `OK` | CloudWatch alarm history. |
| 15:40–15:46 | Separate input-loss interval | Fill reached 53,000 ms at 15:40. The 15:41–15:45 buckets each had 0 fps maximum and 60,000 ms fill. The 15:46 bucket had a 2.897 fps maximum and 60,000 ms fill. |
| 15:42:31.390 | Input alarm transitioned from `OK` to `ALARM` | CloudWatch alarm history. The reviewed window contained no subsequent `OK` transition. |

The Phase 5 test summary records the source-loss signature. The workspace provided no standalone Incident 001 screenshot or operator notes that could assign either interval to the exercise. [Phase 5 test results](../test-results.md#phase-5-observability-and-incident-exercises)

## Diagnosis

Zero source frame rate with sustained fill identifies a disruption at the MediaLive input. The downstream drop in ingest followed the input disruption, and MediaPackage continued to report a small positive byte count. These aggregates cannot distinguish a deliberate OBS stop from another source interruption or show which media tracks continued arriving.

## Recovery and acceptance

CloudWatch verified that source frames and ingest recovered after the first observed interval and that the input alarm returned to `OK`. The later interval is separate. The exact OBS recovery action, channel state at injection, viewer audio and video, manifest advancement, and recovery after the later interval are undocumented.

## Follow-up

For the next approved exercise, record the UTC OBS stop and restart, MediaLive channel state, simultaneous alarm and player observations, and the advancing HLS sequence after recovery. Store sanitized screenshots with the incident report.

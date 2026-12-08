# Incident 004 viewer bandwidth degradation

| Field | Value |
| --- | --- |
| Start and end (UTC) | December 7, 2026. The operator did not supply exact start or end times. |
| Operator and approval reference | Operator ran the browser test and supplied the observations for this report. |
| Exercise or unplanned incident | Controlled Chrome network throttling exercise. |
| Expected live session and affected stage | A live stream was available through CloudFront. The exercise constrained delivery to one browser. |
| Viewer impact | HLS.js selected a lower rendition in Auto and kept video buffered during the sampled interval. |
| Status | Operator-confirmed downshift and recovery to 720p. |

## Baseline and scope

The custom player used HLS.js in Auto mode. The operator applied Chrome network throttling at approximately 1.5 Mbps download, then removed it. The figures below are point-in-time player readings. The bandwidth estimate describes observed delivery throughput. The buffer reading describes playable video ahead of the current position.

## Timeline and evidence

| UTC time | Action or observation | Signal or sanitized evidence |
| --- | --- | --- |
| Time unavailable | Applied the Chrome network throttle. | The player selected 854 × 480 in Auto, estimated 1.48 Mbps, and maintained 11 seconds of buffered video. |
| Time unavailable | Removed throttling. | The player returned to 1280 × 720 in Auto, estimated 8.80 Mbps, and showed 17.3 seconds buffered. |
| Time unavailable | Checked requests after recovery. | The operator observed HTTP 200 for video, audio, and manifest requests. |

![Browser player in Auto at 854 by 480 with 1.48 Mbps estimated bandwidth and 11 seconds buffered beside Chrome throttling settings](../screenshots/phase5-incident-004-480p-adaptation.webp.png)

*During the Phase 5 throttling exercise, the player reported 854 × 480 in Auto, estimated 1.48 Mbps, and showed 11.0 seconds buffered. Chrome DevTools shows the custom 1.5 Mbps download profile.*

## Diagnosis

The test limited the browser's download rate. The lower bandwidth estimate and the automatic move to 480p matched that condition. The buffer remained populated during the reported observation. Phase 5 acceptance for this exercise is based on operator playback and request observations. Exact transition times and per-exercise AWS metric or alarm snapshots were not supplied.

## Recovery and acceptance

Removing the throttle restored the higher estimated throughput. HLS.js returned to 720p without manual rendition selection, and the observed video, audio, and playlist requests succeeded. The exercise verified adaptive switching under a throughput constraint and recovery when that constraint ended. Recovery after a playlist or segment delivery interruption is tracked separately.

## Follow-up

Record an acceptance test for automatic player recovery after interrupted delivery. It should verify that a stalled player resumes following origin recovery without requiring a reload or manual playback action. Keep any operator screenshots with the project evidence and redact identifying URLs or headers before publishing.

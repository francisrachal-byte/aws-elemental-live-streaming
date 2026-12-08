# Screenshot evidence

| Capture | What it shows | Report |
| --- | --- | --- |
| [MediaLive output-delivery alarm](phase5-incident-002-output-delivery-alarm.webp.png) | Rising MediaLive output 4xx errors with steady source input during the ingest deny. | [Incident 002](../incidents/2026-12-07-incident-002-ingest-authorization.md#fault-and-recovery-evidence) |
| [CloudFront origin authorization failure](phase5-incident-003-origin-authorization-failure.we.png) | Rising viewer 4xx and falling origin egress while MediaPackage ingest continued. | [Incident 003](../incidents/2026-12-07-incident-003-origin-authorization.md#observed-impact) |
| [Automatic 480p selection under throttling](phase5-incident-004-480p-adaptation.webp.png) | HLS.js in Auto at 854 × 480, with a 1.48 Mbps estimate and 11.0 seconds buffered. | [Incident 004](../incidents/2026-12-07-incident-004-viewer-bandwidth.md#timeline-and-evidence) |
| [Phase 6 CloudWatch baseline](phase6-healthy-cloudwatch-baseline.webp.png) | Near-30 fps stabilized input, zero output delivery errors, and sustained CMAF ingest. | [Regression Test 001](../incidents/2026-12-08-regression-001-ingest-recovery.md#baseline-and-impact) |
| [Phase 6 player baseline](phase6-healthy-player-baseline.webp.png) | Auto at 1280 × 720, with 24.1 seconds buffered, zero rebuffers, and zero reconnect attempts before the fault. | [Regression Test 001](../incidents/2026-12-08-regression-001-ingest-recovery.md#baseline-and-impact) |
| [Phase 6 CloudWatch ingest failure](phase6-regression-001-cloudwatch-failure.webp.png) | MediaLive output 4xx climbs while MediaPackage ingest and egress fall. | [Regression Test 001](../incidents/2026-12-08-regression-001-ingest-recovery.md#baseline-and-impact) |

# Incident reports

Keep one Markdown report per approved exercise or real incident. Use an ISO date and a short description in the filename. Record UTC times, operator observations, AWS telemetry, recovery and items still unverified. Keep raw logs, policies, credentials, account IDs, stream keys, network addresses, and sensitive URLs out of published evidence.

Phase 5A prepared the exercises. The incident reports record the faults, rollbacks, and browser throttling observations. The historical CloudFormation deployment failures are documented separately. [Incident 001 report](2026-12-07-incident-001-obs-signal-loss.md) · [Incident 002 report](2026-12-07-incident-002-ingest-authorization.md) · [Incident 003 report](2026-12-07-incident-003-origin-authorization.md) · [Incident 004 report](2026-12-07-incident-004-viewer-bandwidth.md) · [Incident response runbook](../runbooks/incident-response.md) · [Incident report template](incident-report-template.md) · [CloudFormation incident](../troubleshooting/cloudformation-channel-creation.md)

Phase 6C repeated the MediaPackage ingest authorization exercise. AWS delivery recovered, and the browser's automatic recovery criterion failed. [Regression Test 001 report](2026-12-08-regression-001-ingest-recovery.md)

The screenshots index maps reviewed captures to their reports and identifies the private baseline image. [Screenshot evidence index](../screenshots/README.md)

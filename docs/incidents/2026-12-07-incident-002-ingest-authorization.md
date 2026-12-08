# Incident 002 MediaLive-to-MediaPackage ingest authorization

The approved exercise on December 7, 2026 added the temporary inline policy `LabIncident002DenyIngest` to the lab MediaLive role. Its only statement denied `mediapackagev2:PutObject` on the exact lab channel. OBS and MediaLive stayed running throughout the exercise. All four alarms were OK before injection.

## Timeline

| UTC | Observation |
| --- | --- |
| 18:19:45.173 | Submitted the temporary deny after arming the rollback guard. |
| 18:19:46.132 | AWS acknowledged the write. A subsequent read-back verified its scope. |
| 18:20:19.000 | First collected MediaLive authorization-error log entry. |
| 18:22:37.067 | MediaLive output-error alarm changed from `OK` to `ALARM`. |
| 18:23:30.229 | Mandatory rollback began. |
| 18:23:32.985 | IAM read-back confirmed the temporary policy was absent, 227.812 seconds after injection and before the 18:24:45.173 deadline. |
| 18:25:19.000 | Latest observed post-rollback MediaLive HTTP 403 log entry. |
| 18:27:00.000 | The sampled minute recorded 23,521,059 ingest bytes, 44 requests, zero MediaLive output 4xx or 5xx errors, and a 30.026 fps input. |
| 18:28:37.065 | MediaLive output-error alarm returned to `OK`. |
| 18:28:46.992 | Verification snapshot confirmed advancing CloudFront HLS and four `OK` alarms. |

## Fault and recovery evidence

The three complete minutes under the fault recorded 48, 67, and 68 MediaLive output 4xx errors. Input stayed between 30.024 and 30.026 fps with zero fill. MediaPackage reported 12,546,168 ingress bytes in the first minute and no byte datapoints in the next two, even as the ingest request counter continued reporting traffic. No transition was recorded for the MediaPackage ingress, MediaLive fill, or CloudFront server-error alarms.

![CloudWatch dashboard showing the MediaLive output-error alarm and a rise in output 4xx errors during Incident 002](../screenshots/phase5-incident-002-output-delivery-alarm.webp.png)

*Phase 5 ingest authorization failure. MediaLive input stayed near 30 fps while output 4xx errors rose and MediaPackage ingest and origin egress bytes fell.*

The original IAM trust, role policy attachments, inline policy, and MediaPackage ingest and playback policies matched their private backups after rollback. Live playback and metrics recovered after IAM policy removal. A fresh Terraform plan reported no changes. The timestamped evidence and raw logs remain in the ignored private incident directory.

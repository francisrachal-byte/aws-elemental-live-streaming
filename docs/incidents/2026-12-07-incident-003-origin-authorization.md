# Incident 003 CloudFront-to-MediaPackage origin authorization

The approved exercise appended one explicit deny for CloudFront `GetObject` and `GetHeadObject` on the lab MediaPackage origin endpoint, conditioned on the designated distribution ARN. The original policy statements, MediaLive ingest permissions, and CloudFront configuration stayed in place.

## Timeline

| UTC | Observation |
| --- | --- |
| 19:08:18.585 | Submitted the temporary policy after the independent rollback guard confirmed readiness. |
| 19:08:20.201 | AWS acknowledged the write. A subsequent read-back matched the reviewed policy. |
| 19:08:44.050 | First captured CloudFront variant GET returned HTTP 403. |
| 19:10:08.747 | CloudFront master GET returned HTTP 403. |
| 19:11:33.596 | Mandatory restoration began at T+3:15.011. |
| 19:11:38.891 | AWS read-back matched the complete original policy at T+3:20.306, before the five-minute deadline. |
| 19:14:03.477 | Recovery verification passed. CloudFront returned HTTP 200 and a variant advanced from sequence 1476 to 1478. Unsigned direct origin access returned HTTP 403. |

## Observed impact

CloudFront returned both HTTP 200 and 403 during the fault. Successful samples included cache hits and misses. The probes therefore established intermittent viewer-facing failure and leave the cause of individual successful fetches unverified.

| Complete minute UTC | MediaPackage ingress bytes | Origin egress bytes | CloudFront requests | CloudFront 4xx rate |
| --- | ---: | ---: | ---: | ---: |
| 19:09 | 23,419,491 | 5,699,726 | 71 | 32.39% |
| 19:10 | 23,622,743 | 2,841 | 8 | 37.50% |
| 19:12 after restore | 22,667,609 | 2,618 | 9 | 33.33% |

MediaPackage received 45 ingest requests in each complete fault minute and 44 in the complete post-restoration minute. CloudFront recorded zero 5xx errors in those sampled minutes, and all four alarms stayed `OK`. Some CloudFront checks still returned 403 after the policy read-back and before the successful recovery check.

![CloudWatch dashboard showing rising CloudFront 4xx errors and falling MediaPackage origin egress during Incident 003](../screenshots/phase5-incident-003-origin-authorization-failure.we.png)

*Phase 5 origin authorization failure. CloudFront viewer 4xx errors rose as MediaPackage origin egress fell. CMAF ingest continued, CloudFront 5xx stayed at zero, and the four alarms configured at the time remained OK.*

The final Terraform plan reported no changes. OBS and MediaLive were left running. Timestamped HTTP responses, cache headers, media sequences, CloudWatch metrics, and alarm history remain in the ignored private incident directory.

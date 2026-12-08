# Phase 5 MediaPackage ingest policy rejection

## Failure

On December 7, 2026, the approved Phase 5 apply created 15 of 20 resources. Cloud Control reported `FAILED` and `InvalidRequest` for the MediaPackage v2 ingest channel policy. MediaPackage returned HTTP 400 with a validation error at `request.policy`. The MediaLive stack depends on this policy, so the stack, the two MediaLive alarms, and the dashboard were left uncreated. The RTMP input was `DETACHED`. CloudFront reached `Deployed`, and the origin playback policy stayed scoped to the distribution.

## Investigation

- IAM returned the intended MediaLive role. The full trust document and inline policy matched the successful Phase 4 configuration. The trust grants MediaLive role assumption with the existing account and channel ARN conditions. The inline policy retains channel-scoped ingest permissions and the existing CloudWatch Logs permissions.
- The targeted MediaPackage channel ARN matched the actual CMAF channel. The recovery plan's full decoded policy JSON matches the previous successful Phase 4 policy, including the role principal, `mediapackagev2:PutObject` action, and exact channel ARN. [MediaPackage ingest authorization](https://docs.aws.amazon.com/mediapackage/latest/userguide/ingest-auth.html)
- Cloud Control's request-status API confirmed the exact failed create request. CloudTrail matched the upstream Cloud Control `CreateResource` request and the MediaPackage `PutChannelPolicy` call, which recorded `ValidationException`. The MediaPackage event omitted the policy body. The Cloud Control event did not provide policy JSON that could be compared. Neither event identified a specific invalid field or an IAM principal lookup result. [Cloud Control request status](https://docs.aws.amazon.com/cloudcontrolapi/latest/APIReference/API_GetResourceRequestStatus.html)
- MediaPackage confirmed the channel policy was absent. Cloud Control reported zero pending or in-progress requests in `us-east-1`. The 15 successful resources were verified in AWS and matched the unchanged resources in the refreshed recovery plan. Local state still included an entry from the failed policy creation. Terraform refresh resolved it as absent while building the plan. No manual state edit was needed.

## Leading hypothesis

The failed Cloud Control event was recorded **9.6 seconds** after IAM reported role creation. An IAM propagation delay could explain why MediaPackage rejected a policy whose documents and references match the prior successful deployment. The validation error is generic and the later IAM read only establishes that the role is visible now. The underlying cause remains unconfirmed. [IAM eventual consistency](https://docs.aws.amazon.com/IAM/latest/UserGuide/troubleshoot.html#troubleshoot_general_eventual-consistency)

## Reviewed recovery plan

`phase5-recovery.tfplan` is a full plan with **5 additions, 0 changes, and 0 destroys**.

| Terraform address | Purpose |
| --- | --- |
| `aws_cloudcontrolapi_resource.package_ingest` | Create the same channel policy using the existing MediaLive role and MediaPackage channel. |
| `aws_cloudformation_stack.medialive` | Create the MediaLive channel after ingest authorization exists. |
| `aws_cloudwatch_metric_alarm.medialive_input_fill` | Bind the input fill alarm to the new channel. |
| `aws_cloudwatch_metric_alarm.medialive_output_errors` | Bind the HTTP delivery error alarm to the new channel and output group. |
| `aws_cloudwatch_dashboard.streaming` | Create the dashboard once all four alarms and metric references exist. |

The plan left the IAM role, its permissions, existing CloudFront configuration, and private origin policy unchanged. Terraform's existing dependencies governed the creation order.

## Recovery result

The approved recovery apply completed with **5 added, 0 changed, and 0 destroyed**. The MediaPackage API returned the exact reviewed ingest policy. CloudFormation reported `CREATE_COMPLETE`, and its channel output matched the MediaLive channel ID. The channel was `IDLE` and `SINGLE_PIPELINE`, with the RTMP input attached. CloudFront remained enabled and `Deployed`.

The dashboard contained all 10 expected widgets and 11 metric series. The MediaLive fill and output alarms reported `INSUFFICIENT_DATA`, the MediaPackage ingest alarm reported `ALARM` with the channel idle, and the CloudFront server-error alarm reported `OK`. Alarm actions remained disabled. Terraform state contained 20 managed resources, all 15 prior identities matched, and a fresh plan found no changes.

AWS accepted the unchanged policy on the later attempt. That result supports the IAM eventual-consistency hypothesis, especially given the 9.6-second gap before the first rejection. The service did not identify which validation check failed, so the successful retry does not conclusively establish the root cause. MediaLive was left idle and no incident exercise ran.

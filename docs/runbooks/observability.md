# Streaming observability

The Terraform dashboard is named `<name-prefix>-streaming`. Open it in the CloudWatch console and use a short time window around the test. Confirm the MediaLive channel is `RUNNING`, OBS is sending video, and the viewer is making requests. Trace the signal from MediaLive input to MediaPackage ingest, then through origin egress to CloudFront and the browser.

## Metric reference

All widgets use 60-second periods and query CloudWatch in `us-east-1`. The CloudFront series also require the metric dimension `Region=Global`. The dashboard uses the deployed resource names and IDs. For MediaLive, use the documented dimension spelling `ChannelId` and the single-pipeline value `Pipeline=0`.

| Namespace | Metric | Dimensions | Statistic and unit | Interpretation |
| --- | --- | --- | --- | --- |
| `AWS/MediaLive` | `InputVideoFrameRate` | `ChannelId`, `Pipeline` | `Maximum`, frames/s | Healthy OBS is about 30 fps. A zero can appear after an established input loses frames. |
| `AWS/MediaLive` | `FillMsec` | `ChannelId`, `Pipeline` | `Maximum`, `Milliseconds` in the lab's historical datapoints | The encoder has inserted fill frames. The reported duration caps at 60,000 ms. |
| `AWS/MediaLive` | `Output4xxErrors`, `Output5xxErrors` | `ChannelId`, `Pipeline`, `OutputGroupName` | `Sum`, count | HTTP errors returned to the managed CMAF output. Compare 4xx and 5xx for authorization and service issues. |
| `AWS/MediaPackage` | `IngressBytes`, `IngressRequestCount` | `ChannelGroup`, `Channel` | `Sum`, bytes and count | Traffic at the CMAF channel. Pair traffic with MediaLive delivery errors and manifest freshness to confirm successful ingest. |
| `AWS/MediaPackage` | `EgressBytes`, `EgressRequestCount` | `ChannelGroup`, `Channel`, `OriginEndpoint` | `Sum`, bytes and count | Origin traffic. A CloudFront cache hit can serve the viewer without origin egress. |
| `AWS/CloudFront` | `Requests` | `DistributionId`, `Region=Global` | `Sum`, count | Viewer request volume and the denominator for error rates. |
| `AWS/CloudFront` | `4xxErrorRate`, `5xxErrorRate` | `DistributionId`, `Region=Global` | `Average`, percent | Viewer-facing errors. A denied origin fetch can show up as 4xx, and a viewer function rejection can also contribute to 4xx. |

`InputLossSeconds` measures RTP or MediaConnect packet loss. For RTMP, use `FillMsec`, frame rate, and OBS/MediaLive state. Phase 4's historical metric inventory confirmed the `FillMsec`, frame-rate, and HTTP output series with the dimensions above. The MediaLive reference lists the `FillMsec` unit as `Count`. A read-only query against the Phase 4 datapoints returned `Milliseconds`. The alarm omits the optional unit filter and compares the reported duration to a millisecond threshold. [MediaLive input metrics](https://docs.aws.amazon.com/medialive/latest/ug/eml-metrics-input-metrics.html) · [MediaLive output metrics](https://docs.aws.amazon.com/medialive/latest/ug/eml-metrics-output-metrics.html) · [MediaPackage v2 metrics](https://docs.aws.amazon.com/mediapackage/latest/userguide/monitoring-cloudwatch.html) · [CloudFront metrics](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/programming-cloudwatch-metrics.html)

## Alarms and planned downtime

| Alarm suffix | Default condition, per minute | Evaluation | Missing data |
| --- | --- | --- | --- |
| `medialive-input-fill` | `FillMsec` max ≥ 1,000 ms | 2 of 3 | `missing` |
| `medialive-output-errors` | `Output4xxErrors + Output5xxErrors` ≥ 1 | 2 of 3 | `missing` |
| `mediapackage-ingest` | `IngressBytes` sum < 1 byte | 3 of 3 | `breaching` |
| `cloudfront-client-errors` | `4xxErrorRate` ≥ 5% when `Requests` ≥ 30 | 2 of 3 | `notBreaching` |
| `cloudfront-server-errors` | `5xxErrorRate` ≥ 5% when `Requests` ≥ 30 | 2 of 3 | `notBreaching` |

Override thresholds in the local `observability_thresholds` Terraform input. `edge_4xx_percent` controls the 4xx threshold and `edge_min_requests` is shared by both CloudFront alarms. Check the raw percentage and request count even when an alarm is OK. One failure in four requests is 25%, while a complete failure in a quiet minute can fall below the gate. Authorized playback probes and origin ingress and egress data help distinguish unexpected origin 403s from intended denials at the viewer function. Wrong IPs, disallowed browser origins, and missing objects can all contribute to the 4xx aggregate. [CloudFront metrics](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/programming-cloudwatch-metrics.html)

### CloudFront 4xx replay

| Incident 003 minute (UTC) | Requests | Viewer 4xx | Qualifies at defaults |
| --- | ---: | ---: | --- |
| 19:08, injection partway through | 76 | 11.84% | Yes |
| 19:09 | 71 | 32.39% | Yes |
| 19:10 | 8 | 37.50% | Below volume floor |
| 19:11, policy restored partway through | 8 | 50.00% | Below volume floor |
| 19:12, post-restoration | 9 | 33.33% | Below volume floor |

The recorded samples meet the two-of-three criterion once the 19:09 datapoint is available. Of the two complete minutes inside the fault, only 19:09 qualifies. The replay establishes threshold coverage for the observed trace. CloudWatch evaluation timing and live transitions still require deployment. [Incident 003 results](../incidents/2026-12-07-incident-003-origin-authorization.md)

Zero is an emitted measurement. A missing datapoint means CloudWatch has no measurement for the series in that interval. Reasons include an idle or initializing pipeline, absent requests, or delayed metric delivery. CloudWatch can evaluate older real datapoints before using the missing-data setting, so state transitions may lag the number of configured periods. For the media output sum, a missing operand can count as zero when the other reports. Check both raw series if a delivery symptom persists. [CloudWatch missing data](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/AlarmThatSendsEmail.html) · [CloudWatch metric math](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/using-metric-math.html)

If output delivery pauses during RTMP loss, the fill series can be sparse. Use OBS state, source frame rate, and MediaPackage ingest together when confirming a complete interruption.

When the channel is intentionally `IDLE`, warming up, or in maintenance, annotate the test window. The ingest alarm can show `ALARM` because it watches for stopped traffic during a planned live session. MediaLive alarms can show `INSUFFICIENT_DATA`. Wait for `RUNNING`, stable source frames, an advancing manifest, and several complete metric periods before interpreting the alarms as live coverage. Default alarm actions are disabled, so these states are visible without notifications.

If notifications were separately approved, supply an existing `us-east-1` SNS topic ARN through `observability_sns_topic_arn` and verify its publish policy and confirmed subscriptions. During maintenance, use `aws cloudwatch disable-alarm-actions --region us-east-1 --alarm-names <lab-alarm-names>` and re-enable actions with `enable-alarm-actions` after recovery and healthy baseline checks. Alarm state still updates. Avoid Terraform changes during this temporary override since a future apply can reset action flags. Phase 5A creates no topics, subscriptions, paid CloudFront metrics, or custom metrics. Those options require separate review. [CloudWatch alarm maintenance](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch_Alarms.html)

## Read-only diagnosis

From the `terraform` directory in the approved AWS account, set up the diagnostic window.

```powershell
$region = 'us-east-1'
$channelId = terraform output -raw medialive_channel_id
$distributionId = terraform output -raw cloudfront_distribution_id
$package = terraform output -json mediapackage | ConvertFrom-Json
$labPrefix = terraform output -raw name_prefix
$start = [DateTime]::UtcNow.AddMinutes(-15).ToString('o')
$end = [DateTime]::UtcNow.ToString('o')
aws medialive describe-channel --region $region --channel-id $channelId --query '{State:State,Class:ChannelClass}'
aws cloudwatch describe-alarms --region $region --alarm-name-prefix $labPrefix --query 'MetricAlarms[].{Name:AlarmName,State:StateValue,Actions:ActionsEnabled}'
```

Use these queries to check each hop. Compare timestamps in UTC. Metric results can be empty immediately after a test.

```powershell
aws cloudwatch get-metric-statistics --region $region --namespace AWS/MediaLive --metric-name FillMsec --dimensions "Name=ChannelId,Value=$channelId" Name=Pipeline,Value=0 --start-time $start --end-time $end --period 60 --statistics Maximum
aws cloudwatch list-metrics --region $region --namespace AWS/MediaLive --metric-name Output4xxErrors --dimensions "Name=ChannelId,Value=$channelId" Name=Pipeline,Value=0
aws cloudwatch get-metric-statistics --region $region --namespace AWS/MediaPackage --metric-name IngressBytes --dimensions "Name=ChannelGroup,Value=$($package.channel_group_name)" "Name=Channel,Value=$($package.channel_name)" --start-time $start --end-time $end --period 60 --statistics Sum
aws cloudwatch get-metric-statistics --region $region --namespace AWS/CloudFront --metric-name Requests --dimensions "Name=DistributionId,Value=$distributionId" Name=Region,Value=Global --start-time $start --end-time $end --period 60 --statistics Sum
```

For output errors, read the exact output group name returned by `list-metrics` and include `Name=OutputGroupName,Value=<group>` in `get-metric-statistics` with `Sum`. For MediaPackage egress, add `Name=OriginEndpoint,Value=<endpoint>` to the channel dimensions. Query CloudFront error rates with `Average`. The [CloudFront runbook](cloudfront-operations.md) has private URL and HTTP checks.

## Retained MediaLive logs

The shared `ElementalMediaLive` group in `us-east-1` reported **14,646 stored bytes** at group level and no group retention period. The four known lab streams had the following decoded message payloads. Counts were read to the end of each stream. No message text was written to this repository.

| Phase | Stream | Events | UTF-8 payload bytes |
| --- | --- | ---: | ---: |
| 3 | Encoder | 74 | 19,610 |
| 3 | As-run | 24 | 4,248 |
| 4 | Encoder | 16 | 4,240 |
| 4 | As-run | 6 | 1,062 |
| **Total** | | **120** | **29,160** |

CloudWatch only reports stored bytes at group level. The per-stream API field always returns zero, so the payload byte counts are estimates of readable message volume. Billing storage can differ because of compression and because the group can include other channels. Retained logs may continue to incur storage charges after Terraform teardown. [DescribeLogStreams](https://docs.aws.amazon.com/cli/latest/reference/logs/describe-log-streams.html) · [CloudWatch Logs retention](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/Working-with-log-groups-and-streams.html) · [CloudWatch pricing](https://aws.amazon.com/cloudwatch/pricing/)

For this shared group, keep an evidence inventory of the exact channel and stream names. After evidence is captured and the account owner approves deletion, remove only the lab's exact encoder and as-run streams. Check other owners and account-level retention policies before proposing any group-wide change. In an account or group dedicated to disposable testing, consider a separately approved seven-day retention policy. This phase only inspected the logs.

# Lab cost management

The figures below estimate an on-demand lab session with MediaLive and MediaPackage in `us-east-1` and CloudFront using North American edge pricing. The streaming service rates were checked December 4, 2026, and CloudFront pay-as-you-go rates were checked December 6, 2026. The hourly estimates exclude taxes, credits, CloudWatch, and applicable public IPv4 fees. The separate monthly CloudWatch estimate follows. [AWS Pricing Calculator](https://calculator.aws/) · [Amazon VPC pricing](https://aws.amazon.com/vpc/pricing/)

## Estimated hourly cost when streaming

The model uses one single-pipeline MediaLive channel, a 720p AVC RTMP input in the 10 Mbps input tier, 30 fps AVC outputs at 2 Mbps (720p) and 1 Mbps (480p), and one separate 128 kbps AAC output for CMAF. It assumes standard video quality and no paid encoder add-ons. [MediaLive pricing](https://aws.amazon.com/medialive/pricing/) · [AWS N. Virginia MediaLive public price list](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSElementalMediaLive/current/us-east-1/index.json) · [MediaPackage v2 output track requirements](https://docs.aws.amazon.com/cdk/api/v2/dotnet/api/Amazon.CDK.AWS.MediaLive.Alpha.MediaPackageV2OutputGroupProps.html)

| Component | Basis | Estimated USD/hour |
| --- | --- | ---: |
| MediaLive input | One HD AVC input in the `L10` tier | $0.1404 |
| MediaLive 720p output | One HD AVC output at up to 30 fps | $0.4212 |
| MediaLive 480p output | One SD AVC output at up to 30 fps | $0.2124 |
| MediaLive AAC output | One separately billed audio-only output | $0.1044 |
| **MediaLive subtotal** | One running single-pipeline channel | **$0.8784** |
| MediaPackage v2 ingest | 3.128 Mbps total × 0.45 GB per Mbps-hour × $0.030/GB | ~$0.042 |
| MediaPackage v2 origination | One viewer averaging 1.5 Mbps including audio, assuming all viewer bytes come from origin, at $0.050/GB | ~$0.034 |
| CloudFront delivery | 0.675 GB and about 3,000 HTTPS requests per viewer-hour, within available pay-as-you-go allowances | $0.00 |
| CloudFront viewer function | About 3,000 invocations per viewer-hour, within the available monthly allowance | $0.00 |
| **Estimated streaming total** | ~$0.92 with no viewers or ~$0.95 with one viewer | **~$0.92–$0.95** |

This estimate uses decimal GB and nominal bitrates. Segment and manifest overhead, viewer-selected renditions, and cache behavior change the measured usage. CloudFront pay-as-you-go monthly allowances include 1 TB of egress, 10 million requests, and 2 million function invocations. After allowances are exhausted, this example adds about $0.06 per viewer-hour at the first paid US, Mexico, and Canada rates of $0.085/GB, $0.01 per 10,000 HTTPS requests, and $0.10 per million function invocations. The one-viewer estimate then totals about $1.01/hour assuming no CloudFront cache hits. Cache hits reduce MediaPackage origination. Denied requests may still generate CloudFront usage. OAC, the HLS policies, and the loopback player add no recurring resource charge under this design. CloudWatch cost depends on log volume, retained data, and alarms. Start with short retention such as seven days and avoid verbose logging outside troubleshooting. [MediaPackage pricing](https://aws.amazon.com/mediapackage/pricing/) · [CloudFront pay-as-you-go pricing](https://aws.amazon.com/cloudfront/pricing/pay-as-you-go/) · [CloudWatch pricing](https://aws.amazon.com/cloudwatch/pricing/)

## CloudWatch costs

| Component | Lab quantity | Estimated USD if monthly allowances are exhausted |
| --- | --- | ---: |
| Custom dashboard | One dashboard with fewer than 50 metric series | $3.00/month |
| Standard alarm metrics | Eight underlying alarm metric series across five alarms, including two metrics for each math alarm | $0.80/month |
| Standard CloudWatch Logs ingestion and archive | Varies with logs actually written and retained | $0.50/GB ingested and $0.03/GB-month of stored data for the first paid US East tier |

Allow about **$3.80/month** for a dashboard and alarms left deployed for a full month at the paid rates, before Logs or API charges. The new 4xx alarm adds about **$0.20/month** at those rates. The published account allowances cover three qualifying dashboards and ten qualifying standard alarm metrics. Actual charges depend on the account's remaining allowances and usage. Some API operations, including `GetMetricData`, have separate pricing. Playback retries may add a small number of CloudFront requests during an outage. The alarm uses standard CloudFront metrics and the player's diagnostics stay in the browser. [CloudWatch pricing](https://aws.amazon.com/cloudwatch/pricing/) · [AWS dashboard rates](https://docs.aws.amazon.com/solutions/latest/distributed-load-testing-on-aws/cost.html) · [CloudFront standard and additional metrics](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/programming-cloudwatch-metrics.html)

The shared MediaLive log group reported 14,646 stored bytes at inspection. The four retained lab streams accounted for 29,160 UTF-8 bytes of message payload, which measures readable volume. CloudWatch provides no billed storage figure per stream. Retained logs may continue to incur storage charges after Terraform teardown. [Retained logs inventory](runbooks/observability.md#retained-medialive-logs)

## Idle charges and session limits

- A stopped MediaLive channel costs $0.01/hour, and its idle RTMP push input costs another $0.01/hour. A detached push input still accrues its idle charge. One stopped channel and one push input cost **$0.02/hour**, or **$14.40 over 30 days** if left idle. [MediaLive pricing rules](https://docs.aws.amazon.com/medialive/latest/ug/pricing.html) · [AWS N. Virginia MediaLive public price list](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSElementalMediaLive/current/us-east-1/index.json)
- Keep MediaLive stopped during CloudFront propagation. Fifteen minutes of idle channel and input time is about $0.005 at those rates. CloudFront deletion also requires a propagation wait after disabling. [CloudFront distribution deletion](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/HowToDeleteDistribution.html)
- MediaLive bills running inputs and outputs even when OBS has stopped sending video. On-demand usage has a 10-minute minimum. Start only for a scheduled test, set a stop reminder, stop the channel at the end of the session, and confirm it reaches `IDLE`. Tear down between tests when the lab will sit unused. [MediaLive pricing](https://aws.amazon.com/medialive/pricing/) · [Starting and stopping MediaLive](https://docs.aws.amazon.com/medialive/latest/ug/starting-stopping-deleting-a-channel.html)
- MediaPackage ingest and origin delivery and CloudFront pay-as-you-go delivery are usage-based. Cached playback traffic, retained logs, configured CloudWatch alarms, and public IPv4 allocations can still contribute to the bill after a test. [MediaPackage pricing](https://aws.amazon.com/mediapackage/pricing/) · [CloudFront pricing](https://aws.amazon.com/cloudfront/pricing/pay-as-you-go/) · [CloudWatch pricing](https://aws.amazon.com/cloudwatch/pricing/) · [Amazon VPC pricing](https://aws.amazon.com/vpc/pricing/)

## Budget alerts

The existing **$30 monthly AWS Cost Budget** was verified and is managed outside this Terraform configuration. For future alert reviews, use **50%, 80%, and 100% actual spend**, plus **100% forecasted spend** when enough billing history is available. In a shared account, activate the `Project` cost allocation tag and use `Project=aws-elemental-live-streaming` to filter eligible spend. Keep an account-wide alert for charges the tag filter misses. Budget updates lag usage, so keep the session stop time and teardown steps as separate controls. [Creating an AWS Cost Budget](https://docs.aws.amazon.com/cost-management/latest/userguide/create-cost-budget.html) · [AWS Budgets best practices](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-best-practices.html) · [Activating cost allocation tags](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/activating-tags.html)

## Teardown after an approved deployment

1. Stop OBS publishing, stop the MediaLive channel, and wait for `IDLE`. Stopping OBS alone leaves the channel running. [MediaLive channel operation](https://docs.aws.amazon.com/medialive/latest/ug/starting-stopping-deleting-a-channel.html)
2. Confirm the AWS identity and region, retain the local state securely, and review `terraform plan -destroy -out=teardown.tfplan` from `terraform/`. Obtain explicit approval before applying the reviewed destroy plan. Keep the saved plan out of Git. [Terraform destroy planning mode](https://developer.hashicorp.com/terraform/cli/commands/plan#planning-modes)
3. Confirm dependency order in the plan, including removal of the dashboard and alarms before their referenced resources, deletion of the MediaLive channel before its attached push input, and disabling CloudFront before deleting the distribution. Verify removal of the input security group, CloudFront origin access control, MediaPackage v2 endpoint and policies, channel and channel group, lab IAM resources, and lab CloudWatch resources. Inventory retained logs for separate cleanup approval. [Deleting a MediaLive input](https://docs.aws.amazon.com/medialive/latest/ug/delete-input.html) · [Deleting a CloudFront distribution](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/HowToDeleteDistribution.html)
4. Check Terraform state, the service inventories, and billing after usage data posts. Look for a detached RTMP push input or retained logs if charges continue. Keep an account-wide budget alert if the account is still in use. [AWS Billing and Cost Management dashboard](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/view-billing-dashboard.html)

See the CloudFront runbook for distribution status and cleanup checks. [CloudFront operations](runbooks/cloudfront-operations.md)

# Live stream operations

Use this runbook after explicit approval to deploy or operate the lab. The examples use PowerShell and AWS CLI v2 from `terraform/`. Select your lab profile through `AWS_PROFILE` or an existing temporary credential session, then confirm the account with `aws sts get-caller-identity`. All regional commands below use `us-east-1`.

## Prepare an approved deployment

Copy `terraform.tfvars.example` to `terraform.tfvars` and provide the OBS encoder's actual public egress IPv4 as `encoder_ipv4_cidr` with a `/32` prefix. Set `rtmp_stream_key` to a random path component. Both values can also be supplied through `TF_VAR_encoder_ipv4_cidr` and `TF_VAR_rtmp_stream_key`. Keep the variables, state, saved plans, and OBS profile private. Terraform's sensitive flag hides values in normal output. Raw state, plan files, and `terraform output -raw` can still expose them. [Terraform sensitive data](https://developer.hashicorp.com/terraform/language/manage-sensitive-data)

With authorized AWS credentials, run `aws cloudformation validate-template --region us-east-1 --template-body file://templates/medialive-channel.yaml` for a template syntax check. Run `terraform plan -out=lab.tfplan` and review the input allowlist, MediaLive stack, scoped role, and private origin. After approval, apply the reviewed plan. Terraform creates and verifies the push input and builds the package channel, policies, and origin before creating the MediaLive stack. Inspect the stack events for errors and confirm the channel is `IDLE` before the test. If creation fails, inspect stack events and Terraform state together before retrying. A failed stack or detached push input can remain in the account. [Terraform planning](https://developer.hashicorp.com/terraform/cli/commands/plan) · [CloudFormation troubleshooting](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/troubleshooting.html)

## Configure OBS and start MediaLive

1. In OBS **Settings → Stream**, choose **Custom**. Use `terraform output -raw rtmp_destination` privately. Split the returned URL at its final `/`. Enter the preceding URL, including `/live`, as **Server**, and enter the final component as **Stream Key**. The input security group authorizes the public source IP. The stream key is a path component, and RTMP is unencrypted. [MediaLive RTMP input](https://docs.aws.amazon.com/medialive/latest/ug/input-rtmp-push.html)
2. In **Settings → Video**, set output resolution to **1280×720** and common FPS to **30**. In **Settings → Output → Streaming** in Advanced mode, select a H.264 encoder, **CBR**, **2500 kbps**, and a **2-second keyframe interval**. Select one stereo AAC audio track at **128 kbps** and use **48 kHz** in **Settings → Audio**. Disable automatic bitrate changes for the controlled test.
3. Set a stop reminder and begin publishing in OBS. Run the commands below and retry the OBS connection if it timed out while MediaLive was starting. A push input responds once the channel is running. [MediaLive start and stop](https://docs.aws.amazon.com/medialive/latest/ug/starting-stopping-deleting-a-channel.html) · [RTMP push handshake](https://docs.aws.amazon.com/medialive/latest/ug/inputs-push-pull.html)

```powershell
$region = 'us-east-1'
$channelId = terraform output -raw medialive_channel_id
$inputId = terraform output -raw medialive_input_id
$package = terraform output -json mediapackage | ConvertFrom-Json
aws medialive describe-input --region $region --input-id $inputId --query '{Class:InputClass,State:State}'
aws medialive start-channel --region $region --channel-id $channelId
aws medialive wait channel-running --region $region --channel-id $channelId
aws medialive describe-channel --region $region --channel-id $channelId --query '{State:State,Pipelines:PipelinesRunningCount}'
```

If the waiter times out, inspect `describe-channel` and the channel alerts before retrying. A healthy session has one running pipeline, confirmed input video and audio, and successful MediaPackage ingest.

## Verify signal and packaging

- Check OBS **Stats** for dropped frames and a stable output rate. In CloudWatch under `AWS/MediaLive`, check `InputVideoFrameRate` for about 30 fps and `InputLossSeconds` for signal loss. Use `ChannelID` and pipeline `0` where supported. Check active channel alerts, output errors, and the `ElementalMediaLive` encoder log stream. [MediaLive input metrics](https://docs.aws.amazon.com/medialive/latest/ug/eml-metrics-input-metrics.html) · [Channel alerts and monitoring](https://docs.aws.amazon.com/medialive/latest/ug/monitoring-console-general.html)
- In `AWS/MediaPackage`, check `IngressRequestCount` for the lab channel group and channel, and inspect the `StatusCode` breakdown for failures. An absent metric can mean no requests arrived. Confirm the channel reports CMAF, and check that 4xx responses are absent before changing IAM. [MediaPackage CloudWatch metrics](https://docs.aws.amazon.com/mediapackage/latest/userguide/monitoring-cloudwatch.html)

```powershell
aws mediapackagev2 get-channel --region $region --channel-group-name $package.channel_group_name --channel-name $package.channel_name --query '{InputType:InputType,OutputLockingMode:OutputLockingMode}'
```

## Test HLS through CloudFront

Use the CloudFront playback procedure for playlist, segment, audio, and CORS checks. Verify that the deployed playback policy is scoped to the CloudFront distribution and that an unsigned direct origin request returns HTTP 403. Keep the local CloudFront manifest URL private. [CloudFront playback checks](cloudfront-operations.md#play-and-verify)

The Phase 3 VLC test used a short-lived, workstation-scoped authorization before CloudFront was added. The authorization was revoked after testing. [Historical Phase 3 test evidence](../test-results.md)

## Stop the session and tear down

Stop OBS, stop the MediaLive channel, and wait for `IDLE`. If the channel is already idle, skip the stop request. Both the stopped channel and the RTMP push input continue to accrue idle charges until deleted. [MediaLive pricing](https://docs.aws.amazon.com/medialive/latest/ug/pricing.html) · [MediaLive channel-stopped waiter](https://docs.aws.amazon.com/cli/latest/reference/medialive/wait/channel-stopped.html)

```powershell
aws medialive stop-channel --region $region --channel-id $channelId
aws medialive wait channel-stopped --region $region --channel-id $channelId
aws medialive describe-channel --region $region --channel-id $channelId --query State
```

Record the stack name (`<name_prefix>-medialive`), `medialive_input_security_group_id`, role name (`<name_prefix>-medialive`), and channel and endpoint identifiers before destroying. Verify that temporary exercise policies have been removed. Terraform removes its managed playback policy during destroy. Run `terraform plan -destroy -out=teardown.tfplan`, review it, then apply the saved destroy plan after explicit approval. The stack deletes the idle channel before Terraform removes the attached input, the role, and the MediaPackage dependencies. Investigate a `DELETE_FAILED` stack through stack events and keep state until cleanup is confirmed. [Deleting MediaLive channels](https://docs.aws.amazon.com/medialive/latest/ug/editing-deleting-channel.html) · [Terraform destroy planning mode](https://developer.hashicorp.com/terraform/cli/commands/plan#planning-modes)

```powershell
$namePrefix = terraform output -raw name_prefix
$stackName = "$namePrefix-medialive"
$roleName = "$namePrefix-medialive"
$inputSecurityGroupId = terraform output -raw medialive_input_security_group_id
terraform plan -destroy -out=teardown.tfplan
```

1. Run `terraform state list` and verify the lab resource addresses are gone. In AWS, verify the stack is deleted, the channel and input IDs are absent, the input security group and IAM role are gone, and the lab channel group is absent. Check remaining resources by exact identifiers if a destroy failed partway. [MediaLive delete input](https://docs.aws.amazon.com/medialive/latest/ug/delete-input.html) · [MediaPackage v2 list channel groups](https://docs.aws.amazon.com/cli/latest/reference/mediapackagev2/list-channel-groups.html)
2. Check `ElementalMediaLive` for this channel's encoder and as-run streams by matching its channel ID with a delimiter. Preserve the lab?s streams as historical evidence. Review any later cleanup separately for approval. The log group is shared in the account and region. Leave unrelated streams intact. Set short log retention only where the account owner has approved a group-wide change. Review any lab metric filters left in the group before removing them. [MediaLive log stream names](https://docs.aws.amazon.com/medialive/latest/ug/working-with-logs.html) · [CloudWatch Logs retention](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/Working-with-log-groups-and-streams.html)
3. Check the Billing dashboard after usage records post for ongoing `AWS Elemental MediaLive`, `AWS Elemental MediaPackage`, CloudWatch, and any applicable public IPv4 charges. If idle charges continue, look for an orphaned channel or detached push input before declaring teardown complete. Keep the budget alert active for the account. [Lab cost management](../cost-management.md) · [AWS Billing dashboard](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/view-billing-dashboard.html)

Use the recorded values to check AWS directly. Each lookup should return the service's resource-not-found result, or `DELETE_COMPLETE` for a deleted CloudFormation stack found by ARN. Investigate `AccessDenied` and unexpected errors separately.

```powershell
aws cloudformation describe-stacks --region $region --stack-name $stackName
aws medialive describe-channel --region $region --channel-id $channelId
aws medialive describe-input --region $region --input-id $inputId --query State
aws medialive describe-input-security-group --region $region --input-security-group-id $inputSecurityGroupId --query State
aws mediapackagev2 get-channel-group --region $region --channel-group-name $package.channel_group_name
aws iam get-role --role-name $roleName
```

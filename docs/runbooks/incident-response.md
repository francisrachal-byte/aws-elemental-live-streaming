# Streaming incident response

Confirm whether a live session is expected. Check MediaLive state, OBS status, the delivery dashboard, and a request from the approved viewer. Locate the first failing hop and keep evidence in UTC. The [observability runbook](observability.md) supplies metric dimensions and read-only commands. The [incident report template](../incidents/incident-report-template.md) captures findings and recovery.

## Exercise controls

These four exercises are prepared for a later approved lab session. Use one operator, one exercise at a time, and a disposable test stream. Confirm the intended account, region, and lab identity before any change. Start with working browser playback, fresh manifests, and several complete metric periods. Record a baseline, set a five-minute fault-window limit, and stop early if recovery is uncertain or another workload is affected. Allow late metrics to arrive after restoring service. Keep URLs, account IDs, stream keys, and raw logs in the private workspace.

## 1. OBS signal loss

1. Keep MediaLive running and stop streaming in OBS. Leave the MediaLive channel, input security group, and downstream configuration in place.
2. Watch OBS's stream status, the source frame-rate and fill charts, and the player buffer. Frame rate can drop to zero or go missing, and fill can rise while the encoder produces replacement content. AWS documents that the managed MediaPackage output pauses delivery on input loss, so ingest and manifest advancement can stall while the player consumes cached or buffered media. Fetch `FillMsec` and inspect MediaLive alerts and channel state. [MediaLive input loss behavior](https://docs.aws.amazon.com/medialive/latest/ug/feature-input-loss.html)
3. Restart publishing from the same OBS profile before the fault-window limit. Verify the expected source frames, fill returning to zero when reported, advancing manifests, and normal video. If the input fails to reconnect, confirm OBS activity, the RTMP destination, and the source IP. If MediaLive has failed, end the exercise, capture the channel state and alerts, and use the normal approved channel recovery procedure.

**Acceptance criteria.** The channel remains `RUNNING` while the source disruption is evidenced by OBS and the MediaLive input or fill signals. Record the alarm transition if two qualifying periods arrive, or record the missing evidence. Restarting OBS restores source frames and live playback.

## 2. MediaLive-to-MediaPackage ingest authorization

Keep OBS and MediaLive running. With separate exercise approval, add one temporary explicit deny of `mediapackagev2:PutObject` for the lab MediaLive role on its exact channel ARN. This isolates the write path while preserving role trust, `GetChannel`, and the pre-existing policy statements. Use the policy procedure below.

```powershell
$policyGet = 'get-channel-policy'
$policyPut = 'put-channel-policy'
$policyScope = @('--channel-group-name', $package.channel_group_name, '--channel-name', $package.channel_name)
$roleArn = aws iam get-role --role-name "$labPrefix-medialive" --query Role.Arn --output text
if ($LASTEXITCODE -ne 0 -or !$roleArn) { throw 'MediaLive role lookup failed.' }
$fault = @{
    Sid = 'ExerciseDenyLabIngest'
    Effect = 'Deny'
    Principal = @{ AWS = $roleArn }
    Action = 'mediapackagev2:PutObject'
    Resource = $package.channel_arn
}
```

Watch input frame rate, MediaLive `Output4xxErrors`, delivery alerts or encoder logs, and MediaPackage ingest and manifest freshness. The source can stay healthy while MediaLive reports denied writes. Ingest traffic may fall or disappear and the player may continue briefly on buffered or cached content. Use the output-error and ingest queries in the observability runbook. Keep the healthy role and channel resources in place. Restore the baseline policy promptly, confirm it matches, and verify fresh packaging and browser playback.

**Acceptance criteria.** OBS input stays healthy and evidence ties the outage to the scoped ingest deny, such as a MediaLive HTTP 4xx or authorization diagnostic plus stalled packaging. After restoration, new MediaPackage content and live playback return. Record whether the output and ingest alarms transition.

## 3. CloudFront-to-MediaPackage origin authorization

Keep ingest running. With separate exercise approval, add one temporary explicit deny for the CloudFront service principal conditioned on the exact distribution ARN and scoped to the lab origin endpoint. Preserve the existing allow statement and viewer restriction.

```powershell
$policyGet = 'get-origin-endpoint-policy'
$policyPut = 'put-origin-endpoint-policy'
$policyScope = @('--channel-group-name', $package.channel_group_name, '--channel-name', $package.channel_name, '--origin-endpoint-name', $package.origin_endpoint_name)
$distributionArn = aws cloudfront get-distribution --id $distributionId --query Distribution.ARN --output text
if ($LASTEXITCODE -ne 0 -or !$distributionArn) { throw 'Lab CloudFront distribution lookup failed.' }
$fault = @{
    Sid = 'ExerciseDenyLabOrigin'
    Effect = 'Deny'
    Principal = @{ Service = 'cloudfront.amazonaws.com' }
    Action = @('mediapackagev2:GetObject', 'mediapackagev2:GetHeadObject')
    Resource = $package.origin_endpoint_arn
    Condition = @{ StringEquals = @{ 'AWS:SourceArn' = $distributionArn } }
}
```

From the allowed workstation, request the CloudFront master and a variant manifest after the short playlist cache lifetime. Read the private output into `$playbackUrl` and use the [CloudFront runbook](cloudfront-operations.md) to inspect HTTP status and `X-Cache`. Incident 003 returned a mix of 200 and 403, including some successful cache misses. Watch the CloudFront 4xx alarm and its request floor. A 403 is a client error and leaves the 5xx rate unaffected. Verify the viewer source IP and browser origin before attributing a 403 to the origin. Check MediaPackage for continuing ingest, then restore the exact endpoint policy and verify fresh playlists and advancing playback. [Incident 003 results](../incidents/2026-12-07-incident-003-origin-authorization.md)

**Acceptance criteria.** A fresh CloudFront fetch is denied while ingest continues. Restoring the policy returns CloudFront playback to HTTP 200 with new media. An unsigned direct-origin request remains denied after restoration. [MediaPackage v2 OAC](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-mediapackage.html)

## Policy exercise procedure

First load the lab outputs and region from the [observability runbook](observability.md). Run `aws sts get-caller-identity --region $region` and verify the approved lab account privately. Run only the variables for the chosen exercise. The commands below preserve the baseline in the ignored `terraform/.terraform` directory. Review the baseline and the appended statement locally before applying it.

```powershell
$currentPolicy = (aws mediapackagev2 $policyGet @policyScope --region $region --query Policy --output text) -join [Environment]::NewLine
if ($LASTEXITCODE -ne 0 -or !$currentPolicy) { throw 'A readable baseline policy is required.' }
$policy = $currentPolicy | ConvertFrom-Json
if (!$policy.Statement -or $policy.Statement.Sid -contains $fault.Sid) { throw 'Unexpected baseline policy.' }
$stamp = [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssfffZ')
$scratch = (Resolve-Path -LiteralPath '.terraform').ProviderPath
$baseline = Join-Path $scratch "$stamp-baseline-policy.json"
$exercise = Join-Path $scratch "$stamp-exercise-policy.json"
[IO.File]::WriteAllText($baseline, $currentPolicy, [Text.UTF8Encoding]::new($false))
$policy.Statement = @($policy.Statement) + $fault
[IO.File]::WriteAllText($exercise, ($policy | ConvertTo-Json -Depth 20), [Text.UTF8Encoding]::new($false))
```

Apply the fault only after recording the baseline file path and agreeing on the rollback deadline. Reserve the scoped policy for this exercise so other operators avoid writing it during the fault window. Use a separate terminal for diagnostics. The following block checks that the live policy still matches the backup and starts restoration after four minutes. If the terminal is interrupted or restore fails, run the baseline command again from a trusted terminal before continuing.

```powershell
$latestPolicy = (aws mediapackagev2 $policyGet @policyScope --region $region --query Policy --output text) -join [Environment]::NewLine
if ($LASTEXITCODE -ne 0 -or $latestPolicy -cne [IO.File]::ReadAllText($baseline)) {
    throw 'The live policy no longer matches the backup. Cancel the fault and review the change.'
}
try {
    aws mediapackagev2 $policyPut @policyScope --region $region --policy "file://$exercise"
    if ($LASTEXITCODE -ne 0) { throw 'The temporary policy update failed.' }
    Write-Host 'The baseline restore starts after four minutes.'
    Start-Sleep -Seconds 240
} finally {
    aws mediapackagev2 $policyPut @policyScope --region $region --policy "file://$baseline"
    if ($LASTEXITCODE -ne 0) { throw 'Policy restore failed. Retry with the saved baseline file immediately.' }
}
```

Read the policy back privately and compare all statements to the backup. Confirm recovery with the exercise acceptance criteria and a fresh read-only Terraform plan. Avoid applying Terraform during the fault window. [PutChannelPolicy CLI](https://docs.aws.amazon.com/cli/latest/reference/mediapackagev2/put-channel-policy.html) · [PutOriginEndpointPolicy CLI](https://docs.aws.amazon.com/cli/latest/reference/mediapackagev2/put-origin-endpoint-policy.html) · [IAM policy evaluation](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html)

## 4. Viewer bandwidth degradation

1. Open the local player in Chromium and select **Auto**. Record resolution, estimated bandwidth, buffer, and successful segment requests at baseline.
2. In DevTools Network, use a custom throttling profile for that tab. Start with about 1.6 Mbps download and 100 ms latency. This is between the nominal video renditions after allowing some space for audio and overhead. Let several segments load. Monitor the player's estimate, resolution, buffer, and Network waterfall. Compare with healthy MediaLive and MediaPackage series and CloudFront HTTP status. Leave OBS, system networking, and AWS configurations in place.
3. Return DevTools to **No throttling** within the fault window. Watch bandwidth and buffer recover. Observe a return to the higher rendition when Auto selects it. Record repeated stalls or absent transitions as observations.

**Acceptance criteria.** While upstream stays healthy, lower throughput is visible and the player moves to 480p in Auto or the test records why that was not observed. Removing throttling restores stable browser playback. A CloudFront 5xx alarm is not expected for a client-only bandwidth constraint. [Chrome DevTools network throttling](https://developer.chrome.com/docs/devtools/network/reference#throttle)

## Player recovery after delivery interruption

Observe **Reconnect attempts**, **Last playback error**, and **Last successful segment** while checking input, ingest, and CloudFront responses. Automatic retries run for up to six minutes from detection, with delays of 1, 2, 4, 8, 16, then 30 seconds. An automatic reconnect still in progress at expiry is stopped. The browser can delay watchdog callbacks in a background or suspended tab. When the player resumes, it checks the deadline before making another automatic attempt.

While playback is requested, roughly 12 seconds without playhead progress trigger the watchdog. A live sequence that stops advancing for three target durations plus two seconds can also trigger recovery, with a 12-second minimum. Approximately 20 seconds of sustained healthy playback renew the budget. A paused player does not accumulate healthy playback time. **Reconnect** starts immediately using the remaining budget or, after expiry, makes one manual attempt. Loading a different manifest starts a new session. Preserve viewer and origin restrictions while diagnosing 403s.

Watch for **Recovered**, verify the playhead and live sequence advance, and confirm the selected quality. A paused player stays paused after reconnecting. If the browser blocks automatic playback, press **Play**. Rebuffer and reconnect counts belong to the loaded source. Latency is relative to the live edge, and native browser HLS can omit the bandwidth and segment-age signals. The local fixture tests exercise these paths without AWS. An approved deployment is needed to verify recovery through CloudFront and MediaPackage.

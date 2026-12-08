# CloudFront and browser playback operations

This runbook covers the CloudFront distribution, private MediaPackage v2 origin, and browser player. Review the current verification status and approved closeout process before operating the lab. [Test results](../test-results.md) · [Final lab closeout](final-lab-closeout.md)

## Historical Phase 4A validation

The Phase 3 teardown was rechecked against Terraform state and AWS service inventories. Two retained channel log streams remain in the shared CloudWatch log group. Terraform formatting and validation passed with AWS provider `6.75.0`. A read-only plan from empty state reported 15 additions, comprising nine ingest resources and six delivery resources.

Headless Chromium decoded both synthetic CMAF renditions and the shared AAC track on loopback. The player showed live status, reported resolution, bandwidth and buffer, switched between 480p and 720p, returned to Auto, and surfaced a missing playlist. Local JavaScript checks exercised allow and deny decisions and Range preflight. Native HLS fallback selection was simulated. Decoding with a native HLS engine and live CloudFront OAC, CORS, caching, playback and teardown checks remain for the next approved test.

## Prepare and provision

1. From the repository root, run `terraform -chdir=terraform state list` and check the AWS account and region for the lab. A clean checkout has no local state file. If state exists, confirm which resources it manages before planning. Keep the existing AWS Budget in place. [Cost management](../cost-management.md)
2. Confirm that the ignored `terraform/terraform.tfvars` has the current workstation public IPv4 `/32` and the private RTMP stream key. The same `/32` controls OBS ingest and viewer access. Use a fresh, full saved plan and review it before requesting approval.
3. Once the reviewed plan is approved and deployed, keep MediaLive stopped. Terraform waits for CloudFront to report `Deployed`. Global distribution updates can take several minutes. The endpoint policy follows the distribution because it needs the exact ARN. CloudFront can return 403 until that policy is attached and effective. [CloudFront OAC for MediaPackage v2](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-mediapackage.html)
4. Verify that CloudFront is enabled and deployed, and that the MediaPackage endpoint policy grants only the CloudFront service principal `GetObject` and `GetHeadObject` conditioned on this distribution ARN. Verify MediaLive is `IDLE` while inspecting these settings. Start it only for the approved live test. [MediaLive operations](live-stream-operations.md)

```powershell
$distributionId = terraform -chdir=terraform output -raw cloudfront_distribution_id
aws cloudfront wait distribution-deployed --id $distributionId
aws cloudfront get-distribution --id $distributionId --query 'Distribution.{Status:Status,Enabled:DistributionConfig.Enabled}' --output table
```

## Play and verify

1. Start MediaLive and send OBS video using the live stream runbook. Wait until MediaPackage shows ingest. [Live stream operations](live-stream-operations.md)
2. Serve the player locally in a separate terminal from the repository root. Open `http://127.0.0.1:8080`, paste the CloudFront manifest URL, select **Load stream**, then press Play. Keep the URL in the local terminal and browser.

   ```powershell
   python -m http.server 8080 --bind 127.0.0.1 --directory player
   ```

   ```powershell
   $playbackUrl = terraform -chdir=terraform output -raw cloudfront_hls_manifest_url
   Write-Host $playbackUrl
   ```

3. Confirm HTTP 200 for the CloudFront master playlist and check for two H.264 video variants and a shared AAC audio group. Use Auto, switch manually to 720p and 480p, and verify the reported resolution and audible playback. A manual switch can briefly rebuffer. Inspect network requests for child playlists, initialization objects, and CMAF segments, and confirm they stay on the CloudFront host. Record status codes and headers with URLs and identifiers removed. The player also shows estimated bandwidth and seconds buffered ahead when the browser exposes those values through HLS.js and the media element. [HLS.js quality control API](https://github.com/video-dev/hls.js/blob/v1.7.4/docs/API.md#quality-switch-control-api)
4. From the allowed workstation, verify GET and HEAD for both loopback origins. From the browser's network panel, copy a CMAF segment URL into the private terminal as `$segmentUrl`. Request the same segment for each Origin, then repeat until `X-Cache` confirms a hit. Check that each response returns its own exact `Access-Control-Allow-Origin` on both hits and misses. Check the byte range status and `Content-Range`, and confirm that preflight returns 204. Observe the expected two-second playlist and 14-day CMAF object freshness. [MediaPackage CDN recommendations](https://docs.aws.amazon.com/mediapackage/latest/userguide/cdn-recommendations.html) · [CloudFront response headers policies](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/modifying-response-headers.html) · [CloudFront Range GETs](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/RangeGETs.html)

   ```powershell
   foreach ($origin in 'http://127.0.0.1:8080', 'http://localhost:8080') {
       curl.exe --silent --show-error --head --header "Origin: $origin" "$playbackUrl"
       curl.exe --silent --show-error --dump-header - --output NUL --header "Origin: $origin" "$segmentUrl"
       curl.exe --silent --show-error --dump-header - --output NUL --header "Origin: $origin" --range 0-127 "$segmentUrl"
       curl.exe --silent --show-error --include --request OPTIONS --header "Origin: $origin" --header 'Access-Control-Request-Method: GET' --header 'Access-Control-Request-Headers: Range' "$segmentUrl"
   }
   ```

5. Expect denial from a different public IP even for a cached object. An anonymous request sent directly to the private MediaPackage origin should also be denied. Use the Terraform `hls_manifest_url` output only for that local negative check. The Phase 3 temporary direct-origin policy is historical. [CloudFront OAC for MediaPackage v2](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-mediapackage.html)

For unexpected 403 responses on the approved workstation, confirm the public IPv4 and loopback page origin, distribution status, and exact endpoint policy. If the workstation's egress address changes, update the private variable and review a fresh plan for the input security group and viewer function. For 404 or an empty playlist, verify MediaLive is running, MediaPackage is ingesting, and the full manifest path was preserved. HLS.js requires the pinned script to load when native HLS is unavailable. Native playback delegates quality selection to the browser.

## Recover a partial deployment

Keep MediaLive idle. Compare `terraform state list` with CloudFront distribution status, CloudFormation stack events, and the MediaPackage endpoint policy. A distribution may still be propagating after a timeout, and an endpoint policy failure can leave a deployed distribution returning 403. An interrupted create can also leave a resource in AWS that Terraform has yet to record. Confirm its ownership and service status before proposing import, recovery, or teardown. For a tainted, rolled-back MediaLive stack, review the replacement and ensure it preserves healthy dependencies as in the Phase 3 recovery. Generate a fresh full plan from the resulting state and review it before seeking approval. [Phase 3 incident and recovery](../troubleshooting/cloudformation-channel-creation.md) · [CloudFormation troubleshooting](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/troubleshooting.html)

## Tear down and verify cleanup

1. Stop OBS and stop MediaLive. Wait for `IDLE`. Save the distribution ID and service identifiers for verification in a private terminal. [Live stream operations](live-stream-operations.md)
2. Review a saved full destroy plan from `terraform/` using `terraform plan -destroy -out=lab-destroy.tfplan`. Apply only the reviewed plan after explicit destroy approval. Keep the plan and Terraform state out of Git. [Terraform destroy planning mode](https://developer.hashicorp.com/terraform/cli/commands/plan#planning-modes)
3. Terraform deletes the endpoint policy, disables CloudFront, waits for disablement to propagate, and deletes the distribution because `retain_on_delete` is false. The distribution must release its references before Terraform deletes the function, OAC, cache policy, response headers policy, and MediaPackage origin. Allow time for this before interpreting a slow destroy as a failure. If interrupted, refresh and review a new destroy plan against the current state. [CloudFront distribution deletion](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/HowToDeleteDistribution.html)
4. Confirm Terraform state is empty and the distribution is absent from CloudFront. Check that the stack reached `DELETE_COMPLETE`, MediaLive and its input and input security group are absent or marked deleted, and the MediaPackage v2 group and lab IAM role are absent. Inspect the shared MediaLive CloudWatch log group for retained streams and apply the separate, approved log cleanup process as needed. The existing budget is managed outside the lab state. [Cost management](../cost-management.md) · [Phase 3 teardown evidence](../test-results.md)

The Phase 4B inventory confirmed that `ElementalMediaLive` in `us-east-1` still holds the Phase 3 channel's encoder and as-run streams. Their names follow the encoder and as-run suffix convention for the historic channel. The group has no retention limit configured. Both streams remain as evidence outside Terraform state and can incur CloudWatch storage charges. [MediaLive log stream names](https://docs.aws.amazon.com/medialive/latest/ug/working-with-logs.html)

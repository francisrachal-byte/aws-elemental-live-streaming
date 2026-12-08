# AWS Elemental Live Streaming

`aws-elemental-live-streaming` is a media operations portfolio project. It delivers live OBS video through AWS Elemental and CloudFront, then uses CloudWatch and controlled exercises to diagnose failures across ingest, encoding, packaging, and playback. The repository includes the infrastructure, operational runbooks, and evidence behind each result.

## Architecture

```mermaid
flowchart LR
    OBS[OBS Studio] -->|RTMP push| ML[MediaLive single pipeline]
    ML -->|CMAF Ingest| MP[MediaPackage v2]
    MP -->|HTTPS with SigV4 OAC| CF[CloudFront]
    CF -->|HLS over HTTPS with IPv4 restriction| Player[Browser HLS player]
    ML -.-> CW[CloudWatch dashboard and alarms]
    MP -.-> CW
    CF -.-> CW
    ML -.-> Logs[CloudWatch encoder and as-run logs]
```

- **OBS Studio** publishes a live audio and video feed to a MediaLive RTMP push input. A MediaLive input security group limits public ingest to the authorized encoder's source IP range. [RTMP push input](https://docs.aws.amazon.com/medialive/latest/ug/input-rtmp-push.html) · [Input security groups](https://docs.aws.amazon.com/medialive/latest/ug/purpose-input-security-groups.html)
- **MediaLive** transcodes a 1280×720 H.264 feed using a `SINGLE_PIPELINE` channel in `us-east-1`. The lab profile assumes 30 fps, 2.5 Mbps input video, and H.264 video renditions at 720p (2 Mbps) and 480p (1 Mbps), with a shared 128 kbps AAC audio track. MediaLive sends these tracks to MediaPackage v2 using CMAF Ingest. [MediaLive delivery to MediaPackage](https://docs.aws.amazon.com/medialive/latest/ug/delivering-to-mediapackage.html)
- **MediaPackage v2** receives the encoded stream and exposes an HLS manifest and media segments at its origin endpoint. [MediaPackage v2 processing flow](https://docs.aws.amazon.com/mediapackage/latest/userguide/what-is-flow-gen.html) · [Terraform AWS Cloud Control origin endpoint reference](https://registry.terraform.io/providers/hashicorp/awscc/latest/docs/resources/mediapackagev2_origin_endpoint)
- **CloudFront** serves HLS over HTTPS. Origin Access Control signs requests to MediaPackage v2, and a viewer-request function restricts playback to the workstation's public IPv4. The **browser player** loads the CloudFront URL and supports automatic and manual quality selection with HLS.js. [CloudFront origin access control for MediaPackage v2](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-mediapackage.html)

## Verification status

| Status | Evidence |
| --- | --- |
| Implemented | Single-pipeline encoding, private MediaPackage v2 origin, CloudFront viewer restriction, five CloudWatch alarms, and a browser HLS player. The full configuration contains 21 managed Terraform resources. |
| Verified in AWS | OBS playback through CloudFront, adaptive bitrate selection, and controlled IAM fault recovery. During Regression Test 001, rollback restored AWS delivery, both video renditions and shared audio advanced, and Terraform reported zero drift. |
| Verified locally | The player handled short delivery interruptions and resumed video and decoded audio after a four-minute synthetic HTTP outage. |
| Known limitation | In Regression Test 001, AWS recovered and the original browser stayed ended. A local diagnostic confirmed that a browser-generated pause at the end of a live MediaSource can clear the player’s playback intent. The trigger in the original session remains unconfirmed. |
| Teardown verified | Terraform destroyed all 21 lab resources. The state is empty, and AWS inventory checks found no remaining lab streaming infrastructure. The budget and eight retained log streams were preserved. [Final teardown evidence](docs/test-results.md#final-phase-6-teardown) |
| Outstanding | The live CloudFront 4xx alarm transition exercise was deferred at closeout. Native HLS end-of-stream recovery remains unverified. |

[Test results](docs/test-results.md) · [Operational incident reports](docs/incidents/README.md) · [Known player limitation](docs/incidents/2026-12-08-regression-001-ingest-recovery.md) · [Final validation and teardown](docs/runbooks/final-lab-closeout.md)

## Repository layout

| Path | Purpose |
| --- | --- |
| `AGENTS.md` | Project rules for phase scope, documentation checks, security, and deployment approval. |
| `README.md` | Project architecture, verified results, and reproduction instructions. |
| `.gitignore` | Excludes local Terraform artifacts, credential files, and common editor and OS clutter. |
| `terraform/` | Terraform root module for the lab, including the MediaLive channel template under `templates/`. |
| `docs/` | Architecture decisions, cost estimates, test results, troubleshooting, and operational runbooks. |
| `scripts/` | Local synthetic HLS fault and playback verification. |
| `player/` | Static browser HLS player for local use. |


## Validate from a clean checkout

Local Terraform validation and browser tests can run from source without AWS credentials, Terraform state, or a deployed stream. Terraform needs the locked provider from the HashiCorp Registry or a local provider mirror. The browser tests use loopback-generated HLS.

```powershell
terraform -chdir=terraform init -backend=false -lockfile=readonly
terraform -chdir=terraform fmt -check -recursive
terraform -chdir=terraform validate
```

`versions.tf` selects HashiCorp's AWS provider from the 6.75 patch line, and `.terraform.lock.hcl` records the exact installed release. `main.tf` explicitly selects the local backend. `locals.tf` combines the environment with the project name to form a prefix such as `aws-elemental-live-streaming-lab`. It also defines the shared tags and stream profile. `providers.tf` uses the region and tags from `locals.tf`, and `outputs.tf` exposes the name prefix and profile for inspection. [Terraform local backend](https://developer.hashicorp.com/terraform/language/backend/local) · [Provider versioning and lock file](https://developer.hashicorp.com/terraform/tutorials/configuration-language/provider-versioning)

## Approved AWS deployment

Terraform manages the RTMP input, IAM, and MediaPackage v2. The MediaLive channel is owned by a Terraform-managed CloudFormation stack so it can use the managed MediaPackage v2 CMAF output group. The HLS origin is private by default. For the provider findings, alternatives, and ownership boundaries, see the [Phase 2 architecture decisions](docs/architecture-decisions.md).

For an approved deployment, initialize the local backend with `terraform -chdir=terraform init`. Copy `terraform/terraform.tfvars.example` to the ignored `terraform/terraform.tfvars` and supply the workstation’s public IPv4 `/32` and a private random RTMP key locally. Use the standard AWS credential chain and review a fresh saved plan before applying. [Live stream operations](docs/runbooks/live-stream-operations.md) · [CloudFront operations](docs/runbooks/cloudfront-operations.md)

## Run the browser player locally

From the repository root, start a loopback-only HTTP server.

```powershell
python -m http.server 8080 --bind 127.0.0.1 --directory player
```

Open `http://127.0.0.1:8080`. Once an approved CloudFront deployment is ready and MediaLive is producing output, retrieve the playback URL locally, paste it into the player, select **Load stream**, and press Play.

```powershell
terraform -chdir=terraform output -raw cloudfront_hls_manifest_url
```

The page loads HLS.js 1.7.4 from its pinned script URL. Browsers with native HLS can use their own playback engine when HLS.js is unavailable or unsupported. The URL field starts empty and is held only on the open page.

After detecting a delivery outage, the player retries for up to six minutes, with delays of 1, 2, 4, 8, 16, then 30 seconds. **Reconnect** tries immediately within the existing budget, or makes one attempt after that budget expires. The player preserves pause and the selected quality when available. It renews the automatic budget after 20 seconds of sustained healthy playback. Diagnostics show estimated live-edge latency, rebuffers, reconnect attempts, the latest playback error, and elapsed time since the last successful media segment. Native HLS exposes fewer signals. [Player recovery runbook](docs/runbooks/incident-response.md#player-recovery-after-delivery-interruption)

### Reproduce the local player tests

From the repository root on Windows, use Node.js and an installed Chrome or Edge browser. The test script generates H.264 and AAC media, serves it on loopback, and injects HTTP faults. Allow about six minutes for the real-time prolonged outage and retry exhaustion tests, which run in parallel. Dependencies and generated media stay under the ignored Terraform cache. The player continues to use its existing pinned CDN bundle at runtime.

```powershell
npm.cmd install --prefix terraform/.terraform/phase6a-player-test --no-audit --no-fund hls.js@1.7.4 playwright-core@1.65.2 @ffmpeg-installer/win32-x64@4.1.0
node scripts/test-player.cjs
```

## Cost and access

Review pricing before the first deployment and keep test streams time-boxed. Stop MediaLive after each session and account for idle push input charges when planning teardown. [MediaLive pricing model](https://docs.aws.amazon.com/medialive/latest/ug/pricing.html)

Use narrowly scoped IAM and resource policies, keep AWS credentials and stream keys outside Git, and obtain explicit approval before deploying AWS resources or running `terraform apply`. The portfolio scope is frozen, with player enhancements, automation, and CI/CD deferred. See [lab cost management](docs/cost-management.md) for running and idle estimates and a budget alert plan.

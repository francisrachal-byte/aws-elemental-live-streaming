# Project instructions

- Build `aws-elemental-live-streaming` as a learning and professional portfolio project. Work one phase at a time and keep changes within the requested phase.
- Follow the planned path from OBS Studio over RTMP to AWS Elemental MediaLive, AWS Elemental MediaPackage v2, Amazon CloudFront, and an HLS player.
- Use `us-east-1` for regional AWS resources and a `SINGLE_PIPELINE` MediaLive channel. CloudFront is a global service.
- Use Terraform for infrastructure, IAM for access, CloudWatch for observability, and the AWS CLI for operational verification.
- Explain each file and resource introduced, including its purpose and how it fits into the stream or operational workflow.
- Verify current official AWS documentation and the applicable Terraform provider documentation before choosing resource types, arguments, or integrations. Confirm the selected provider version supports the required features.
- Prioritize cost control. Review pricing and potential idle charges before proposing a deployment, and document how to stop test sessions and clean up billable resources.
- Apply least privilege to IAM and resource policies. Limit public RTMP ingest to the authorized encoder's source CIDR and restrict access to the MediaPackage origin through CloudFront origin access control.
- Obtain explicit user approval before deploying any AWS resources or running `terraform apply`, including deployments through the AWS CLI or GitHub Actions.
- Keep credentials, secrets, stream keys, Terraform state, and saved plans out of Git. Use placeholders in committed examples and track `.terraform.lock.hcl` once Terraform generates it.
- The project scope is frozen for the AWS Cloud Support Engineer (Media) application. Complete the reviewed teardown after approval, then prepare the GitHub README, architecture diagram, sanitized screenshots, and incident reports for the portfolio. Defer further live tests, player development, new features, automation scripts, and CI/CD.

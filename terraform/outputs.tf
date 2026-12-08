output "name_prefix" {
  description = "Prefix for future resource names, followed by a service or function suffix."
  value       = local.name_prefix
}

output "stream_profile" {
  description = "Ingest, channel class, and encoding settings for the lab."
  value       = local.stream_profile
}

output "medialive_channel_id" {
  description = "MediaLive channel ID for AWS CLI operations."
  value       = aws_cloudformation_stack.medialive.outputs["ChannelId"]
}

output "medialive_input_id" {
  description = "MediaLive RTMP input ID."
  value       = aws_medialive_input.obs.id
}

output "medialive_input_security_group_id" {
  description = "MediaLive input security group ID for teardown verification."
  value       = aws_medialive_input_security_group.obs.id
}

output "mediapackage" {
  description = "Identifiers for the MediaPackage v2 channel and its origin endpoint."
  value = {
    channel_group_name   = aws_media_packagev2_channel_group.lab.name
    channel_name         = local.package_channel_name
    channel_arn          = local.package_channel_arn
    origin_endpoint_name = local.package_origin_name
    origin_endpoint_arn  = jsondecode(aws_cloudcontrolapi_resource.package_origin.properties).Arn
  }
}

output "rtmp_destination" {
  description = "Private RTMP publish URL, including the stream key."
  value       = data.aws_medialive_input.obs.destinations[0].url
  sensitive   = true
}

output "hls_manifest_url" {
  description = "Private MediaPackage v2 HLS multivariant manifest URL."
  value       = local.mediapackage_manifest_url
  sensitive   = true
}

output "cloudfront_hls_manifest_url" {
  description = "Lab CloudFront playback URL with the original MediaPackage manifest path."
  value       = "https://${aws_cloudfront_distribution.hls.domain_name}${local.hls_manifest_path}"
  sensitive   = true
}

output "cloudfront_distribution_id" {
  description = "CloudFront distribution ID for deployment status and teardown checks."
  value       = aws_cloudfront_distribution.hls.id
}


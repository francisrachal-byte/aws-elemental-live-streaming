locals {
  package_channel_name = "${local.name_prefix}-package"
  package_origin_name  = "hls"
  hls_manifest_name    = "index"
  package_channel_arn  = jsondecode(aws_cloudcontrolapi_resource.package_channel.properties).Arn
}

resource "aws_media_packagev2_channel_group" "lab" {
  name        = "${local.name_prefix}-group"
  description = "MediaPackage v2 channel group for the streaming lab"
}

# The locked AWS provider exposes these types through its Cloud Control resource.
resource "aws_cloudcontrolapi_resource" "package_channel" {
  type_name = "AWS::MediaPackageV2::Channel"
  desired_state = jsonencode({
    ChannelGroupName  = aws_media_packagev2_channel_group.lab.name
    ChannelName       = local.package_channel_name
    InputType         = local.stream_profile.ingest
    OutputLockingMode = "NON_EPOCH_LOCKED"
    Tags              = [for key, value in local.default_tags : { Key = key, Value = value }]
  })
}

resource "aws_cloudcontrolapi_resource" "package_ingest" {
  type_name = "AWS::MediaPackageV2::ChannelPolicy"
  desired_state = jsonencode({
    ChannelGroupName = aws_media_packagev2_channel_group.lab.name
    ChannelName      = local.package_channel_name
    Policy = {
      Version = "2012-10-17"
      Statement = [{
        Sid       = "AllowLabMediaLiveIngest"
        Effect    = "Allow"
        Principal = { AWS = aws_iam_role.medialive.arn }
        Action    = "mediapackagev2:PutObject"
        Resource  = local.package_channel_arn
      }]
    }
  })
}

resource "aws_cloudcontrolapi_resource" "package_origin" {
  type_name = "AWS::MediaPackageV2::OriginEndpoint"
  desired_state = jsonencode({
    ChannelGroupName   = aws_media_packagev2_channel_group.lab.name
    ChannelName        = local.package_channel_name
    OriginEndpointName = local.package_origin_name
    ContainerType      = "CMAF"
    Segment            = { SegmentDurationSeconds = local.stream_profile.segment_seconds }
    HlsManifests       = [{ ManifestName = local.hls_manifest_name, ManifestWindowSeconds = 60 }]
    Tags               = [for key, value in local.default_tags : { Key = key, Value = value }]
  })

  depends_on = [aws_cloudcontrolapi_resource.package_channel]
}

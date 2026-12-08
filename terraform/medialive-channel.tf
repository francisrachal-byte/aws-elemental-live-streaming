resource "aws_cloudformation_stack" "medialive" {
  name          = "${local.name_prefix}-medialive"
  template_body = file("${path.module}/templates/medialive-channel.yaml")

  parameters = {
    ChannelName              = "${local.name_prefix}-channel"
    ChannelClass             = local.stream_profile.channel_class
    InputId                  = aws_medialive_input.obs.id
    InputCodec               = local.stream_profile.input.codec
    InputMaximumBitrate      = local.stream_profile.input.maximum_bitrate_tier
    MediaLiveRoleArn         = aws_iam_role.medialive.arn
    MediaPackageChannelGroup = aws_media_packagev2_channel_group.lab.name
    MediaPackageChannel      = local.package_channel_name
    OutputFrameRate          = tostring(local.stream_profile.input.frame_rate)
    GopFrames                = tostring(local.stream_profile.gop_seconds * local.stream_profile.input.frame_rate)
    SegmentSeconds           = tostring(local.stream_profile.segment_seconds)
    HdWidth                  = tostring(local.stream_profile.video_renditions["720p"].width)
    HdHeight                 = tostring(local.stream_profile.video_renditions["720p"].height)
    HdBitrate                = tostring(local.stream_profile.video_renditions["720p"].video_bitrate_bps)
    HdBufferSize             = tostring(2 * local.stream_profile.video_renditions["720p"].video_bitrate_bps)
    SdWidth                  = tostring(local.stream_profile.video_renditions["480p"].width)
    SdHeight                 = tostring(local.stream_profile.video_renditions["480p"].height)
    SdBitrate                = tostring(local.stream_profile.video_renditions["480p"].video_bitrate_bps)
    SdBufferSize             = tostring(2 * local.stream_profile.video_renditions["480p"].video_bitrate_bps)
    AudioBitrate             = tostring(local.stream_profile.audio.bitrate_bps)
    AudioSampleRate          = tostring(local.stream_profile.audio.sample_rate_hz)
    ProjectTag               = local.default_tags.Project
    EnvironmentTag           = local.default_tags.Environment
    ManagedByTag             = local.default_tags.ManagedBy
    PurposeTag               = local.default_tags.Purpose
  }

  depends_on = [
    aws_iam_role_policy.medialive,
    aws_cloudcontrolapi_resource.package_ingest,
    aws_cloudcontrolapi_resource.package_origin,
  ]
}

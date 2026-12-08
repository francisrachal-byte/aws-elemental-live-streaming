locals {
  aws_region  = "us-east-1"
  project     = "aws-elemental-live-streaming"
  name_prefix = "${local.project}-${var.environment}"

  default_tags = {
    Project     = local.project
    Environment = var.environment
    ManagedBy   = "Terraform"
    Purpose     = "Live streaming lab"
  }

  # Shared encoding and packaging settings. OBS applies the source values.
  stream_profile = {
    channel_class   = "SINGLE_PIPELINE"
    ingest          = "CMAF"
    gop_seconds     = 2
    segment_seconds = 4

    input = {
      type                 = "RTMP_PUSH"
      codec                = "AVC"
      width                = 1280
      height               = 720
      frame_rate           = 30
      video_bitrate_bps    = 2500000
      maximum_bitrate_tier = "MAX_10_MBPS"
    }

    video_renditions = {
      "720p" = { width = 1280, height = 720, codec = "AVC", frame_rate = 30, video_bitrate_bps = 2000000 }
      "480p" = { width = 854, height = 480, codec = "AVC", frame_rate = 30, video_bitrate_bps = 1000000 }
    }

    audio = { codec = "AAC", bitrate_bps = 128000, sample_rate_hz = 48000 }
  }
}

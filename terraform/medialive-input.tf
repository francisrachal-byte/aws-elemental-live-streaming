resource "aws_medialive_input_security_group" "obs" {
  whitelist_rules {
    cidr = var.encoder_ipv4_cidr
  }

  tags = { Name = "${local.name_prefix}-obs-ingest" }
}

resource "aws_medialive_input" "obs" {
  name                  = "${local.name_prefix}-rtmp"
  type                  = local.stream_profile.input.type
  input_security_groups = [aws_medialive_input_security_group.obs.id]

  # The provider sends one destination. AWS reports the resulting class on read.
  destinations {
    stream_name = "live/${var.rtmp_stream_key}"
  }

  lifecycle {
    postcondition {
      condition     = self.input_class == local.stream_profile.channel_class
      error_message = "MediaLive must report a SINGLE_PIPELINE input before the channel can attach it."
    }
  }
}

data "aws_medialive_input" "obs" {
  id = aws_medialive_input.obs.id
}

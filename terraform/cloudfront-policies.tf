resource "aws_cloudfront_cache_policy" "hls" {
  name        = "${local.name_prefix}-hls"
  comment     = "Honor MediaPackage TTLs for HLS playlists and CMAF objects"
  min_ttl     = 0
  default_ttl = 0
  max_ttl     = 1209600

  parameters_in_cache_key_and_forwarded_to_origin {
    cookies_config {
      cookie_behavior = "none"
    }

    headers_config {
      header_behavior = "none"
    }

    query_strings_config {
      query_string_behavior = "whitelist"
      query_strings {
        items = ["aws.manifestfilter", "aws.manifestsettings", "_HLS_msn", "_HLS_part"]
      }
    }
  }
}

resource "aws_cloudfront_response_headers_policy" "hls" {
  name    = "${local.name_prefix}-hls"
  comment = "Allow local browser playback from the lab player"

  cors_config {
    access_control_allow_credentials = false
    access_control_max_age_sec       = local.hls_cors_max_age
    origin_override                  = true

    access_control_allow_origins {
      items = local.hls_browser_origins
    }

    access_control_allow_methods {
      items = ["GET", "HEAD", "OPTIONS"]
    }

    access_control_allow_headers {
      items = local.hls_cors_headers
    }

    access_control_expose_headers {
      items = ["Accept-Ranges", "Content-Range"]
    }
  }
}

resource "aws_cloudcontrolapi_resource" "package_origin_policy" {
  type_name = "AWS::MediaPackageV2::OriginEndpointPolicy"
  desired_state = jsonencode({
    ChannelGroupName   = aws_media_packagev2_channel_group.lab.name
    ChannelName        = local.package_channel_name
    OriginEndpointName = local.package_origin_name
    Policy = {
      Version = "2012-10-17"
      Statement = [{
        Sid       = "AllowLabCloudFrontPlayback"
        Effect    = "Allow"
        Principal = { Service = "cloudfront.amazonaws.com" }
        Action    = ["mediapackagev2:GetObject", "mediapackagev2:GetHeadObject"]
        Resource  = jsondecode(aws_cloudcontrolapi_resource.package_origin.properties).Arn
        Condition = {
          StringEquals = { "AWS:SourceArn" = aws_cloudfront_distribution.hls.arn }
        }
      }]
    }
  })
}

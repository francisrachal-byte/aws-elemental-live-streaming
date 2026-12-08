locals {
  hls_origin_id             = "mediapackage-v2-hls"
  mediapackage_manifest_url = one(jsondecode(aws_cloudcontrolapi_resource.package_origin.properties).HlsManifestUrls)
  hls_manifest_path         = regex("^https://[^/]+(/.+)$", local.mediapackage_manifest_url)[0]
  hls_browser_origins       = ["http://127.0.0.1:8080", "http://localhost:8080"]
  hls_cors_headers          = ["Range"]
  hls_cors_max_age          = 300
}

resource "aws_cloudfront_origin_access_control" "hls" {
  name                              = "${local.name_prefix}-hls"
  description                       = "Sign requests to the lab MediaPackage v2 origin"
  origin_access_control_origin_type = "mediapackagev2"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

resource "aws_cloudfront_function" "viewer" {
  name    = "${local.name_prefix}-hls-viewer"
  comment = "Limit lab playback to the workstation and handle browser preflight"
  runtime = "cloudfront-js-2.0"
  publish = true

  code = templatefile("${path.module}/templates/cloudfront-viewer.js.tftpl", {
    viewer_ip    = trimsuffix(var.encoder_ipv4_cidr, "/32")
    cors_origins = local.hls_browser_origins
    cors_headers = local.hls_cors_headers
    cors_max_age = local.hls_cors_max_age
  })
}

resource "aws_cloudfront_distribution" "hls" {
  enabled             = true
  comment             = "${local.name_prefix} HLS playback"
  is_ipv6_enabled     = false
  http_version        = "http2"
  price_class         = "PriceClass_100"
  retain_on_delete    = false
  wait_for_deployment = true

  origin {
    domain_name              = aws_media_packagev2_channel_group.lab.egress_domain
    origin_id                = local.hls_origin_id
    origin_access_control_id = aws_cloudfront_origin_access_control.hls.id

    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "https-only"
      origin_ssl_protocols   = ["TLSv1.2"]
    }
  }

  default_cache_behavior {
    target_origin_id           = local.hls_origin_id
    viewer_protocol_policy     = "https-only"
    allowed_methods            = ["GET", "HEAD", "OPTIONS"]
    cached_methods             = ["GET", "HEAD"]
    cache_policy_id            = aws_cloudfront_cache_policy.hls.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.hls.id

    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.viewer.arn
    }
  }

  custom_error_response {
    error_code            = 403
    error_caching_min_ttl = 0
  }

  custom_error_response {
    error_code            = 404
    error_caching_min_ttl = 0
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    cloudfront_default_certificate = true
  }

  # The endpoint policy is attached after the distribution has an ARN.
  depends_on = [aws_cloudcontrolapi_resource.package_origin]
}

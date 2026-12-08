locals {
  monitoring_period = 60
  # Read the existing single output group's name without changing the channel template.
  medialive_output_group = one(regexall("(?m)^[ \t]*- Name: ([A-Za-z0-9_-]+)[ \t]*\r?\n[ \t]+OutputGroupSettings:", aws_cloudformation_stack.medialive.template_body))[0]

  medialive_dimensions = {
    ChannelId = aws_cloudformation_stack.medialive.outputs["ChannelId"]
    Pipeline  = "0"
  }
  medialive_output_dimensions = merge(local.medialive_dimensions, { OutputGroupName = local.medialive_output_group })
  package_channel_dimensions = {
    ChannelGroup = aws_media_packagev2_channel_group.lab.name
    Channel      = jsondecode(aws_cloudcontrolapi_resource.package_channel.desired_state).ChannelName
  }
  package_endpoint_dimensions = merge(local.package_channel_dimensions, {
    OriginEndpoint = jsondecode(aws_cloudcontrolapi_resource.package_origin.desired_state).OriginEndpointName
  })
  cloudfront_dimensions = {
    DistributionId = aws_cloudfront_distribution.hls.id
    Region         = "Global"
  }
  monitoring_alarm_actions = var.observability_sns_topic_arn == null ? [] : [var.observability_sns_topic_arn]

  monitoring_charts = [
    {
      title      = "MediaLive source video · frames per second"
      x          = 0, y = 6, width = 8
      namespace  = "AWS/MediaLive"
      dimensions = local.medialive_dimensions
      series     = [{ name = "InputVideoFrameRate", stat = "Maximum" }]
    },
    {
      title      = "MediaLive fill duration · milliseconds"
      x          = 8, y = 6, width = 8
      namespace  = "AWS/MediaLive"
      dimensions = local.medialive_dimensions
      series     = [{ name = "FillMsec", stat = "Maximum" }]
    },
    {
      title      = "MediaLive output delivery errors · count"
      x          = 16, y = 6, width = 8
      namespace  = "AWS/MediaLive"
      dimensions = local.medialive_output_dimensions
      series     = [{ name = "Output4xxErrors", stat = "Sum" }, { name = "Output5xxErrors", stat = "Sum" }]
    },
    {
      title      = "MediaPackage CMAF ingest · bytes / requests"
      x          = 0, y = 12, width = 12
      namespace  = "AWS/MediaPackage"
      dimensions = local.package_channel_dimensions
      series = [
        { name = "IngressBytes", stat = "Sum" },
        { name = "IngressRequestCount", stat = "Sum", yAxis = "right" },
      ]
    },
    {
      title      = "MediaPackage origin egress · bytes / requests"
      x          = 12, y = 12, width = 12
      namespace  = "AWS/MediaPackage"
      dimensions = local.package_endpoint_dimensions
      series = [
        { name = "EgressBytes", stat = "Sum" },
        { name = "EgressRequestCount", stat = "Sum", yAxis = "right" },
      ]
    },
    {
      title      = "CloudFront viewer requests · count"
      x          = 0, y = 18, width = 12
      namespace  = "AWS/CloudFront"
      dimensions = local.cloudfront_dimensions
      series     = [{ name = "Requests", stat = "Sum" }]
    },
    {
      title      = "CloudFront viewer errors · percent"
      x          = 12, y = 18, width = 12
      namespace  = "AWS/CloudFront"
      dimensions = local.cloudfront_dimensions
      series     = [{ name = "4xxErrorRate", stat = "Average" }, { name = "5xxErrorRate", stat = "Average" }]
    },
  ]
}

resource "aws_cloudwatch_metric_alarm" "medialive_input_fill" {
  alarm_name          = "${local.name_prefix}-medialive-input-fill"
  alarm_description   = "MediaLive is producing fill frames on pipeline 0. Check OBS and the source frame rate."
  namespace           = "AWS/MediaLive"
  metric_name         = "FillMsec"
  dimensions          = local.medialive_dimensions
  statistic           = "Maximum"
  period              = local.monitoring_period
  comparison_operator = "GreaterThanOrEqualToThreshold"
  threshold           = var.observability_thresholds.fill_msec
  evaluation_periods  = 3
  datapoints_to_alarm = 2
  treat_missing_data  = "missing"
  actions_enabled     = var.observability_sns_topic_arn != null
  alarm_actions       = local.monitoring_alarm_actions
}

resource "aws_cloudwatch_metric_alarm" "medialive_output_errors" {
  alarm_name          = "${local.name_prefix}-medialive-output-errors"
  alarm_description   = "MediaLive is receiving HTTP delivery errors from the MediaPackage destination."
  comparison_operator = "GreaterThanOrEqualToThreshold"
  threshold           = var.observability_thresholds.output_errors
  evaluation_periods  = 3
  datapoints_to_alarm = 2
  treat_missing_data  = "missing"
  actions_enabled     = var.observability_sns_topic_arn != null
  alarm_actions       = local.monitoring_alarm_actions

  metric_query {
    id          = "delivery_errors"
    expression  = "client_errors + server_errors"
    label       = "MediaLive output HTTP 4xx and 5xx"
    return_data = true
  }

  dynamic "metric_query" {
    for_each = { client_errors = "Output4xxErrors", server_errors = "Output5xxErrors" }
    content {
      id          = metric_query.key
      return_data = false

      metric {
        namespace   = "AWS/MediaLive"
        metric_name = metric_query.value
        dimensions  = local.medialive_output_dimensions
        period      = local.monitoring_period
        stat        = "Sum"
      }
    }
  }
}

resource "aws_cloudwatch_metric_alarm" "mediapackage_ingest" {
  alarm_name          = "${local.name_prefix}-mediapackage-ingest"
  alarm_description   = "MediaPackage CMAF ingest is below the byte floor or missing. Expected while the lab is idle."
  namespace           = "AWS/MediaPackage"
  metric_name         = "IngressBytes"
  dimensions          = local.package_channel_dimensions
  statistic           = "Sum"
  period              = local.monitoring_period
  comparison_operator = "LessThanThreshold"
  threshold           = var.observability_thresholds.ingest_min_bytes
  evaluation_periods  = 3
  datapoints_to_alarm = 3
  treat_missing_data  = "breaching"
  actions_enabled     = var.observability_sns_topic_arn != null
  alarm_actions       = local.monitoring_alarm_actions
}

resource "aws_cloudwatch_metric_alarm" "cloudfront_server_errors" {
  alarm_name          = "${local.name_prefix}-cloudfront-server-errors"
  alarm_description   = "CloudFront 5xx rate is elevated in periods with enough viewer requests."
  comparison_operator = "GreaterThanOrEqualToThreshold"
  threshold           = var.observability_thresholds.edge_5xx_percent
  evaluation_periods  = 3
  datapoints_to_alarm = 2
  treat_missing_data  = "notBreaching"
  actions_enabled     = var.observability_sns_topic_arn != null
  alarm_actions       = local.monitoring_alarm_actions

  metric_query {
    id          = "volume_gated_5xx"
    expression  = "IF(requests >= ${var.observability_thresholds.edge_min_requests}, server_rate)"
    label       = "5xx rate when request volume meets the floor"
    return_data = true
  }

  metric_query {
    id          = "requests"
    return_data = false

    metric {
      namespace   = "AWS/CloudFront"
      metric_name = "Requests"
      dimensions  = local.cloudfront_dimensions
      period      = local.monitoring_period
      stat        = "Sum"
    }
  }

  metric_query {
    id          = "server_rate"
    return_data = false

    metric {
      namespace   = "AWS/CloudFront"
      metric_name = "5xxErrorRate"
      dimensions  = local.cloudfront_dimensions
      period      = local.monitoring_period
      stat        = "Average"
    }
  }
}

resource "aws_cloudwatch_metric_alarm" "cloudfront_client_errors" {
  alarm_name          = "${local.name_prefix}-cloudfront-client-errors"
  alarm_description   = "CloudFront 4xx rate is elevated in periods with enough viewer requests. Check viewer restrictions and origin authorization."
  comparison_operator = "GreaterThanOrEqualToThreshold"
  threshold           = var.observability_thresholds.edge_4xx_percent
  evaluation_periods  = 3
  datapoints_to_alarm = 2
  treat_missing_data  = "notBreaching"
  actions_enabled     = var.observability_sns_topic_arn != null
  alarm_actions       = local.monitoring_alarm_actions

  metric_query {
    id          = "volume_gated_4xx"
    expression  = "IF(requests >= ${var.observability_thresholds.edge_min_requests}, client_rate)"
    label       = "4xx rate when request volume meets the floor"
    return_data = true
  }

  metric_query {
    id          = "requests"
    return_data = false

    metric {
      namespace   = "AWS/CloudFront"
      metric_name = "Requests"
      dimensions  = local.cloudfront_dimensions
      period      = local.monitoring_period
      stat        = "Sum"
    }
  }

  metric_query {
    id          = "client_rate"
    return_data = false

    metric {
      namespace   = "AWS/CloudFront"
      metric_name = "4xxErrorRate"
      dimensions  = local.cloudfront_dimensions
      period      = local.monitoring_period
      stat        = "Average"
    }
  }
}

resource "aws_cloudwatch_dashboard" "streaming" {
  dashboard_name = "${local.name_prefix}-streaming"
  dashboard_body = jsonencode({
    start          = "-PT3H"
    periodOverride = "inherit"
    widgets = concat([
      {
        type = "text", x = 0, y = 0, width = 24, height = 3
        properties = {
          markdown = "## Live stream operations\nCheck MediaLive state before triage. Trace OBS input, MediaLive output, MediaPackage ingest and origin egress, then CloudFront and the player."
        }
      },
      {
        type = "alarm", x = 0, y = 3, width = 24, height = 3
        properties = {
          title = "Streaming alarm status"
          alarms = [
            aws_cloudwatch_metric_alarm.medialive_input_fill.arn,
            aws_cloudwatch_metric_alarm.medialive_output_errors.arn,
            aws_cloudwatch_metric_alarm.mediapackage_ingest.arn,
            aws_cloudwatch_metric_alarm.cloudfront_client_errors.arn,
            aws_cloudwatch_metric_alarm.cloudfront_server_errors.arn,
          ]
        }
      },
      {
        type = "text", x = 0, y = 24, width = 24, height = 3
        properties = {
          markdown = "### Interpret the signals\nMissing ingest is expected while IDLE or warming up. A zero datapoint is a reported measurement. Compare CloudFront error percentages with request counts and use the incident runbook during maintenance."
        }
      },
      ], [
      for chart in local.monitoring_charts : {
        type = "metric", x = chart.x, y = chart.y, width = chart.width, height = 6
        properties = {
          title   = chart.title
          view    = "timeSeries"
          region  = local.aws_region
          period  = local.monitoring_period
          stacked = false
          metrics = [
            for series in chart.series : concat(
              [chart.namespace, series.name],
              flatten([for name, value in chart.dimensions : [name, value]]),
              [{ stat = series.stat, yAxis = try(series.yAxis, "left") }],
            )
          ]
        }
      }
    ])
  })
}

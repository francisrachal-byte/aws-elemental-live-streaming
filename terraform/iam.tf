data "aws_caller_identity" "current" {}

data "aws_partition" "current" {}

locals {
  account_id        = data.aws_caller_identity.current.account_id
  partition         = data.aws_partition.current.partition
  medialive_arn     = "arn:${local.partition}:medialive:${local.aws_region}:${local.account_id}"
  medialive_log_arn = "arn:${local.partition}:logs:${local.aws_region}:${local.account_id}:log-group:ElementalMediaLive"
}

resource "aws_iam_role" "medialive" {
  name = "${local.name_prefix}-medialive"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "medialive.amazonaws.com" }
      Action    = "sts:AssumeRole"
      Condition = {
        StringEquals = { "aws:SourceAccount" = local.account_id }
        ArnLike      = { "aws:SourceArn" = "${local.medialive_arn}:channel:*" }
      }
    }]
  })
}

resource "aws_iam_role_policy" "medialive" {
  name = "stream-ingest-and-logs"
  role = aws_iam_role.medialive.name

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "DiscoverLabMediaPackageIngest"
        Effect   = "Allow"
        Action   = "mediapackagev2:GetChannel"
        Resource = [aws_media_packagev2_channel_group.lab.arn, local.package_channel_arn]
      },
      {
        Sid      = "WriteCmafToLabChannel"
        Effect   = "Allow"
        Action   = "mediapackagev2:PutObject"
        Resource = local.package_channel_arn
      },
      {
        Sid      = "ManageMediaLiveLogGroup"
        Effect   = "Allow"
        Action   = ["logs:CreateLogGroup", "logs:DescribeLogStreams", "logs:PutMetricFilter", "logs:PutRetentionPolicy"]
        Resource = [local.medialive_log_arn, "${local.medialive_log_arn}:*"]
      },
      {
        Sid      = "WriteMediaLiveLogStreams"
        Effect   = "Allow"
        Action   = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = "${local.medialive_log_arn}:log-stream:arn_${local.partition}_medialive_${local.aws_region}_${local.account_id}_channel_*"
      },
      {
        Sid       = "DiscoverLogGroupsInRegion"
        Effect    = "Allow"
        Action    = "logs:DescribeLogGroups"
        Resource  = "*"
        Condition = { StringEquals = { "aws:RequestedRegion" = local.aws_region } }
      }
    ]
  })
}

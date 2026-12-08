variable "environment" {
  description = "Short environment name used in resource names and tags."
  type        = string
  default     = "lab"
  nullable    = false

  validation {
    condition     = can(regex("^[a-z][a-z0-9]{0,11}$", var.environment))
    error_message = "Use 1 to 12 lowercase letters or digits, starting with a letter."
  }
}

variable "encoder_ipv4_cidr" {
  description = "Public egress IPv4 address of the OBS encoder as a single-host /32 CIDR."
  type        = string
  nullable    = false
  sensitive   = true

  validation {
    condition = (
      can(cidrnetmask(var.encoder_ipv4_cidr)) &&
      try("${cidrhost(var.encoder_ipv4_cidr, 0)}/32" == var.encoder_ipv4_cidr, false) &&
      alltrue([for pattern in [
        "^(0|10|127|22[4-9]|2[34][0-9]|25[0-5])\\.",
        "^100\\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\\.",
        "^(169\\.254|172\\.(1[6-9]|2[0-9]|3[01])|192\\.168|198\\.(18|19))\\.",
        "^(192\\.0\\.(0|2)|192\\.88\\.99|198\\.51\\.100|203\\.0\\.113)\\."
      ] : !can(regex(pattern, var.encoder_ipv4_cidr))])
    )
    error_message = "Provide one public IPv4 address using /32 CIDR notation. Private, reserved, and example addresses are unsuitable."
  }
}

variable "rtmp_stream_key" {
  description = "Private OBS stream name component. Supply a random value through local inputs."
  type        = string
  nullable    = false
  sensitive   = true

  validation {
    condition     = can(regex("^[A-Za-z0-9_-]{16,64}$", var.rtmp_stream_key))
    error_message = "Use 16 to 64 letters, digits, underscores, or hyphens."
  }
}

variable "observability_thresholds" {
  description = "Per-minute thresholds for the lab alarms and CloudFront request-volume gate."
  type = object({
    fill_msec         = optional(number, 1000)
    output_errors     = optional(number, 1)
    ingest_min_bytes  = optional(number, 1)
    edge_4xx_percent  = optional(number, 5)
    edge_5xx_percent  = optional(number, 5)
    edge_min_requests = optional(number, 30)
  })
  default  = {}
  nullable = false

  validation {
    condition = (
      var.observability_thresholds.fill_msec > 0 && var.observability_thresholds.fill_msec <= 60000 &&
      var.observability_thresholds.output_errors >= 1 && floor(var.observability_thresholds.output_errors) == var.observability_thresholds.output_errors &&
      var.observability_thresholds.ingest_min_bytes >= 1 &&
      var.observability_thresholds.edge_4xx_percent > 0 && var.observability_thresholds.edge_4xx_percent <= 100 &&
      var.observability_thresholds.edge_5xx_percent > 0 && var.observability_thresholds.edge_5xx_percent <= 100 &&
      var.observability_thresholds.edge_min_requests >= 1 && floor(var.observability_thresholds.edge_min_requests) == var.observability_thresholds.edge_min_requests
    )
    error_message = "Use a fill threshold above 0 and at most 60,000 ms, a positive ingest-byte floor, CloudFront error thresholds above 0 and at most 100 percent, and positive whole request and output error counts."
  }
}

variable "observability_sns_topic_arn" {
  description = "Optional existing, approved SNS topic in us-east-1 for alarm notifications. Null keeps alarm actions disabled."
  type        = string
  default     = null

  validation {
    condition     = var.observability_sns_topic_arn == null || can(regex("^arn:aws:sns:us-east-1:[0-9]{12}:[A-Za-z0-9_-]{1,256}$", var.observability_sns_topic_arn))
    error_message = "Supply an existing standard SNS topic ARN in us-east-1, or leave the value null."
  }
}

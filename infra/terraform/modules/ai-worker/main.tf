# Tai nguyen tao tay truoc day, dua vao Terraform bang import (envs/staging/imports.tf).
# prevent_destroy: plan nao doi xoa queue hoac Lambda deu bao loi.

# ---------- Queues ----------
resource "aws_sqs_queue" "comments_dlq" {
  name                      = "liveorder-dev-realtime-comments-dlq"
  message_retention_seconds = 1209600 # 14 ngay, du thoi gian xem lai message loi

  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_sqs_queue" "comments" {
  name                       = "liveorder-dev-realtime-comments"
  message_retention_seconds  = 345600
  visibility_timeout_seconds = 120 # 6 lan timeout cua Lambda

  # Worker tra loi o lan giao thu 3 khi Gemini het luot goi, nen phai lon hon 3
  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.comments_dlq.arn
    maxReceiveCount     = 5
  })

  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_sqs_queue" "results_dlq" {
  name                      = "liveorder-dev-ai-worker-results-dlq"
  message_retention_seconds = 1209600

  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_sqs_queue" "results" {
  name                       = "liveorder-dev-ai-worker-results"
  message_retention_seconds  = 345600
  visibility_timeout_seconds = 30

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.results_dlq.arn
    maxReceiveCount     = 5
  })

  lifecycle {
    prevent_destroy = true
  }
}

# ---------- Quyen cua Lambda ----------
data "aws_iam_policy_document" "worker" {
  statement {
    sid = "ConsumeComments"
    actions = [
      "sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:GetQueueAttributes",
      "sqs:ChangeMessageVisibility",
    ]
    resources = [aws_sqs_queue.comments.arn]
  }
  statement {
    sid       = "PublishResults"
    actions   = ["sqs:SendMessage"]
    resources = [aws_sqs_queue.results.arn]
  }
  statement {
    sid       = "ReadGeminiKey"
    actions   = ["ssm:GetParameter"]
    resources = ["arn:aws:ssm:${var.region}:${var.account_id}:parameter${var.gemini_key_ssm_param}"]
  }
}

resource "aws_iam_role_policy" "worker" {
  name   = "ai-worker"
  role   = var.lambda_role_name
  policy = data.aws_iam_policy_document.worker.json
}

data "aws_iam_role" "worker" {
  name = var.lambda_role_name
}

# ---------- Lambda ----------
resource "aws_lambda_function" "worker" {
  function_name = "${var.name}-ai-worker"
  role          = data.aws_iam_role.worker.arn
  runtime       = "python3.14"
  handler       = "lambda_handler.handler"
  architectures = ["x86_64"]
  memory_size   = 512
  timeout       = 20 # lon hon 10 s cho mot lan goi Gemini, de con kip fallback

  # Code do .github/workflows/deploy-worker.yml cap nhat; file nay khong duoc doc
  filename = "managed-by-github-actions.zip"

  environment {
    variables = {
      COMMERCE_RESULT_QUEUE_URL   = aws_sqs_queue.results.url
      AI_WORKER_USE_AI            = tostring(var.ai_enabled)
      GEMINI_API_KEY_SSM_PARAM    = var.gemini_key_ssm_param
      GEMINI_MIN_INTERVAL_SECONDS = tostring(var.gemini_min_interval_seconds)
    }
  }

  lifecycle {
    prevent_destroy = true
    ignore_changes  = [filename, source_code_hash]
  }

  depends_on = [aws_iam_role_policy.worker]
}

resource "aws_lambda_event_source_mapping" "comments" {
  event_source_arn        = aws_sqs_queue.comments.arn
  function_name           = aws_lambda_function.worker.arn
  batch_size              = 1
  function_response_types = ["ReportBatchItemFailures"]

  # Chan so lan goi Gemini song song; comment con lai cho trong SQS
  scaling_config {
    maximum_concurrency = 2
  }
}

# ---------- Alarm: co message roi vao DLQ ----------
resource "aws_cloudwatch_metric_alarm" "dlq" {
  for_each = {
    comments = aws_sqs_queue.comments_dlq.name
    results  = aws_sqs_queue.results_dlq.name
  }

  alarm_name          = "${var.name}-${each.key}-dlq-not-empty"
  namespace           = "AWS/SQS"
  metric_name         = "ApproximateNumberOfMessagesVisible"
  dimensions          = { QueueName = each.value }
  statistic           = "Maximum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 0
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
}

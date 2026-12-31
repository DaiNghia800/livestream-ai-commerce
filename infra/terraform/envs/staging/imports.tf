# Nhan quan ly tai nguyen tao tay; khong tao lai va khong mat message.
# Sang tai khoan AWS moi thi xoa file nay.
import {
  to = module.ai_worker.aws_sqs_queue.comments
  id = "https://sqs.ap-southeast-1.amazonaws.com/553288148257/liveorder-dev-realtime-comments"
}

import {
  to = module.ai_worker.aws_sqs_queue.comments_dlq
  id = "https://sqs.ap-southeast-1.amazonaws.com/553288148257/liveorder-dev-realtime-comments-dlq"
}

import {
  to = module.ai_worker.aws_sqs_queue.results
  id = "https://sqs.ap-southeast-1.amazonaws.com/553288148257/liveorder-dev-ai-worker-results"
}

import {
  to = module.ai_worker.aws_sqs_queue.results_dlq
  id = "https://sqs.ap-southeast-1.amazonaws.com/553288148257/liveorder-dev-ai-worker-results-dlq"
}

import {
  to = module.ai_worker.aws_lambda_function.worker
  id = "liveorder-staging-ai-worker"
}

import {
  to = module.ai_worker.aws_lambda_event_source_mapping.comments
  id = "74670ffe-7157-496a-893d-2afb12d84bc4"
}

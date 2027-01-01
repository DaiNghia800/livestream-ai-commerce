variable "name" {
  type = string
}

variable "region" {
  type = string
}

variable "account_id" {
  type = string
}

variable "lambda_role_name" {
  description = "Execution role created by the Lambda console; Terraform only adds a policy to it"
  type        = string
}

variable "ai_enabled" {
  description = "Let the worker call Gemini for comments the regex is not sure about"
  type        = bool
  default     = false
}

variable "gemini_key_ssm_param" {
  description = "Name of the SecureString created by hand, so the key never enters the state"
  type        = string
}

variable "gemini_min_interval_seconds" {
  description = "Minimum gap between Gemini calls in one instance; keep it >= 120 / RPM for 2 instances"
  type        = number
  default     = 8
}

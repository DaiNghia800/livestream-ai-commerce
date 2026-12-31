variable "name" {
  type = string
}

variable "github_repo" {
  type = string
}

variable "github_branch" {
  type = string
}

variable "passrole_arns" {
  type = list(string)
}

variable "worker_arn" {
  type = string
}

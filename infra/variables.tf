# Root inputs forwarded to modules/environment. Defaults describe production;
# staging overrides arrive through staging.tfvars.

variable "env" {
  description = "Target environment (staging | production). Choose via -var-file."
  type        = string
  default     = "production"

  validation {
    condition     = contains(["staging", "production"], var.env)
    error_message = "env must be staging or production."
  }
}

variable "aws_region" {
  description = "AWS region hosting the environment."
  type        = string
  default     = "us-east-1"
}

variable "eks_cluster_name" {
  description = "Existing EKS cluster name (control plane is managed upstream)."
  type        = string
}

variable "node_role_arn" {
  description = "IAM role ARN used by EKS worker nodes."
  type        = string
}

variable "node_subnet_ids" {
  description = "Private subnet IDs for worker nodes."
  type        = list(string)
}

variable "node_instance_types" {
  description = "Node instance types."
  type        = list(string)
  default     = ["m6i.large"]
}

variable "node_desired_size" {
  description = "Desired node count."
  type        = number
  default     = 3
}

variable "node_min_size" {
  description = "Minimum node count."
  type        = number
  default     = 2
}

variable "node_max_size" {
  description = "Maximum node count."
  type        = number
  default     = 6
}

variable "vpc_id" {
  description = "VPC for ALB, target groups and RDS."
  type        = string
}

variable "database_engine" {
  description = "sqlite (PVC) or rds (managed instance)."
  type        = string
  default     = "rds"
}

variable "database_subnet_ids" {
  description = "Private subnets for RDS."
  type        = list(string)
  default     = []
}

variable "rds_instance_class" {
  description = "RDS instance class."
  type        = string
  default     = "db.t4g.medium"
}

variable "rds_allocated_storage_gb" {
  description = "RDS allocated storage, GiB."
  type        = number
  default     = 50
}

variable "sqlite_storage_size" {
  description = "SQLite PVC size."
  type        = string
  default     = "20Gi"
}

variable "kubernetes_namespace" {
  description = "Namespace receiving backend manifests and the SQLite PVC."
  type        = string
  default     = "ai-net"
}

variable "secrets_kms_key_arn" {
  description = "Optional CMK for Secrets Manager."
  type        = string
  default     = null
}

variable "secret_recovery_window_days" {
  description = "Secrets Manager recovery window (0 for staging)."
  type        = number
  default     = 30
}

variable "alb_subnet_ids" {
  description = "Public subnet IDs for the ALB."
  type        = list(string)
}

variable "alb_certificate_arn" {
  description = "Optional ACM certificate for HTTPS listener."
  type        = string
  default     = null
}

variable "backend_port" {
  description = "Backend container port used by the ALB target group."
  type        = number
  default     = 3000
}

variable "cloudfront_enabled" {
  description = "Create the CloudFront distribution."
  type        = bool
  default     = true
}

variable "cloudfront_price_class" {
  description = "CloudFront price class."
  type        = string
  default     = "PriceClass_All"
}

variable "cloudfront_domain_name" {
  description = "Alias served by CloudFront."
  type        = string
  default     = ""
}

variable "cloudfront_acm_certificate_arn" {
  description = "us-east-1 ACM certificate for the alias."
  type        = string
  default     = null
}

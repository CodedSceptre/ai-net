# Inputs of the reusable ai-net environment module.
#
# The module is parameterised by `env` (staging | production) and provisions
# the workload-facing slice of an environment: EKS node group, database
# (RDS instance or SQLite PVC), Secrets Manager secrets, ALB and CloudFront.
# The EKS control plane itself is owned upstream (see README.md).

variable "env" {
  description = "Environment identifier. Drives naming, tagging and sizing defaults."
  type        = string

  validation {
    condition     = contains(["staging", "production"], var.env)
    error_message = "env must be one of: staging, production."
  }
}

variable "name_prefix" {
  description = "Resource name prefix; defaults to ai-net-<env>."
  type        = string
  default     = ""
}

variable "tags" {
  description = "Additional tags merged onto every provisioned resource."
  type        = map(string)
  default     = {}
}

# ── EKS node group ───────────────────────────────────────────────────────────

variable "eks_cluster_name" {
  description = "Name of the existing EKS cluster the node group joins."
  type        = string
}

variable "node_role_arn" {
  description = "IAM role ARN assumed by the EKS worker nodes."
  type        = string
}

variable "node_subnet_ids" {
  description = "Private subnet IDs for the EKS worker nodes."
  type        = list(string)
}

variable "node_instance_types" {
  description = "EC2 instance types for the backend/general node group."
  type        = list(string)
  default    = ["t3.medium"]
}

variable "node_desired_size" {
  description = "Desired node count."
  type        = number
  default     = 2
}

variable "node_min_size" {
  description = "Minimum node count (scale-down floor)."
  type        = number
  default     = 1
}

variable "node_max_size" {
  description = "Maximum node count (scale-up ceiling)."
  type        = number
  default     = 3
}

variable "node_disk_size_gb" {
  description = "Root volume size per node, in GiB."
  type        = number
  default     = 30
}

variable "node_labels" {
  description = "Kubernetes labels applied to every node in the group."
  type        = map(string)
  default     = {}
}

# ── Kubernetes access (SQLite PVC) ───────────────────────────────────────────

variable "kubernetes_namespace" {
  description = "Namespace receiving the SQLite PersistentVolumeClaim."
  type        = string
  default     = "ai-net"
}

# ── Database ─────────────────────────────────────────────────────────────────

variable "database_engine" {
  description = "Database mode: `sqlite` (PVC) or `rds` (managed instance)."
  type        = string
  default     = "sqlite"

  validation {
    condition     = contains(["sqlite", "rds"], var.database_engine)
    error_message = "database_engine must be sqlite or rds."
  }
}

variable "vpc_id" {
  description = "VPC hosting ALB, target groups and RDS subnets."
  type        = string
}

variable "database_subnet_ids" {
  description = "Private subnet IDs for RDS (unused in sqlite mode)."
  type        = list(string)
  default     = []
}

variable "database_security_group_ingress_cidrs" {
  description = "CIDRs allowed to reach the database security group."
  type        = list(string)
  default     = ["10.0.0.0/8"]
}

variable "rds_instance_class" {
  description = "RDS instance class (rds mode only)."
  type        = string
  default     = "db.t4g.small"
}

variable "rds_allocated_storage_gb" {
  description = "RDS allocated storage in GiB (rds mode only)."
  type        = number
  default     = 20
}

variable "rds_engine" {
  description = "RDS engine (rds mode only)."
  type        = string
  default     = "postgres"
}

variable "rds_engine_version" {
  description = "RDS engine version (rds mode only)."
  type        = string
  default     = "16.3"
}

variable "rds_username" {
  description = "RDS master username (rds mode only)."
  type        = string
  default     = "ai_net"
}

variable "sqlite_storage_size" {
  description = "Size of the SQLite PersistentVolumeClaim."
  type        = string
  default     = "10Gi"
}

variable "sqlite_storage_class" {
  description = "StorageClass backing the SQLite PersistentVolumeClaim."
  type        = string
  default     = "gp3"
}

# ── Secrets Manager ──────────────────────────────────────────────────────────

variable "secrets_kms_key_arn" {
  description = "Optional KMS key ARN used to encrypt Secrets Manager secrets."
  type        = string
  default     = null
}

variable "secret_recovery_window_days" {
  description = "Secrets Manager recovery window; 0 destroys immediately (staging)."
  type        = number
  default     = 7
}

variable "coordinator_secret_value" {
  description = "Initial JSON payload for the coordinator keypair secret. Leave null to manage versions out-of-band (key rotation workflow writes them)."
  type        = string
  sensitive   = true
  default     = null
}

variable "venice_api_key" {
  description = "Venice AI API key stored in Secrets Manager. Leave null to populate out-of-band."
  type        = string
  sensitive   = true
  default     = null
}

# ── ALB ─────────────────────────────────────────────────────────────────────

variable "alb_subnet_ids" {
  description = "Public subnet IDs for the application load balancer."
  type        = list(string)
}

variable "alb_ingress_cidrs" {
  description = "CIDRs allowed to reach the ALB security group."
  type        = list(string)
  default     = ["0.0.0.0/0"]
}

variable "alb_internal" {
  description = "Whether the ALB is internal."
  type        = bool
  default     = false
}

variable "alb_idle_timeout_seconds" {
  description = "ALB idle timeout in seconds."
  type        = number
  default     = 60
}

variable "backend_port" {
  description = "Port the backend container listens on (ALB target port)."
  type        = number
  default     = 3000
}

variable "alb_certificate_arn" {
  description = "ACM certificate ARN enabling the HTTPS listener."
  type        = string
  default     = null
}

# ── CloudFront ───────────────────────────────────────────────────────────────

variable "cloudfront_enabled" {
  description = "Whether to create the CloudFront distribution."
  type        = bool
  default     = true
}

variable "cloudfront_price_class" {
  description = "CloudFront price class (PriceClass_100 | _200 | All)."
  type        = string
  default     = "PriceClass_100"
}

variable "cloudfront_domain_name" {
  description = "CNAME served by the distribution (aliases)."
  type        = string
  default     = ""
}

variable "cloudfront_acm_certificate_arn" {
  description = "Us-east-1 ACM certificate for the CloudFront alias."
  type        = string
  default     = null
}

variable "cloudfront_default_ttl_seconds" {
  description = "Default TTL of the distribution's default cache behavior."
  type        = number
  default     = 0
}

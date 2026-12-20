# ai-net environment stack.
#
# One reusable module (modules/environment) parameterised by `env` keeps
# staging and production structurally identical; only sizing differs, and that
# lives entirely in staging.tfvars / production.tfvars.
#
#   terraform init
#   terraform plan  -var-file=staging.tfvars
#   terraform apply -var-file=production.tfvars

terraform {
  required_version = ">= 1.6.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
    kubernetes = {
      source  = "hashicorp/kubernetes"
      version = "~> 2.25"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }

  # Remote state is supplied per environment so staging and production never
  # share a bucket key:
  #   terraform init -backend-config=backend/staging.hcl
  #   terraform init -backend-config=backend/production.hcl
  backend "s3" {
    key = "ai-net/terraform.tfstate"
  }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Environment = var.env
      ManagedBy    = "terraform"
      Repository   = "ai-net"
    }
  }
}

# Kubernetes access for the SQLite PVC provisioned by the module. Credentials
# are resolved from the target EKS cluster rather than a kubeconfig file so
# plan/apply work from CI runners.
data "aws_eks_cluster" "environment" {
  name = var.eks_cluster_name
}

data "aws_eks_cluster_auth" "environment" {
  name = var.eks_cluster_name
}

provider "kubernetes" {
  host                   = data.aws_eks_cluster.environment.endpoint
  cluster_ca_certificate = base64decode(data.aws_eks_cluster.environment.certificate_authority[0].data)
  token                 = data.aws_eks_cluster_auth.environment.token
}

module "environment" {
  source = "./modules/environment"

  env = var.env

  # ── EKS ────────────────────────────────────────────────────────────────
  eks_cluster_name    = var.eks_cluster_name
  node_role_arn       = var.node_role_arn
  node_subnet_ids     = var.node_subnet_ids
  node_instance_types = var.node_instance_types
  node_desired_size   = var.node_desired_size
  node_min_size       = var.node_min_size
  node_max_size       = var.node_max_size
  node_labels          = { workload = "ai-net-backend" }

  # ── Database ────────────────────────────────────────────────────────────
  database_engine = var.database_engine
  vpc_id          = var.vpc_id
  database_subnet_ids = var.database_subnet_ids
  rds_instance_class   = var.rds_instance_class
  rds_allocated_storage_gb = var.rds_allocated_storage_gb
  sqlite_storage_size       = var.sqlite_storage_size
  kubernetes_namespace      = var.kubernetes_namespace

  # ── Secrets ──────────────────────────────────────────────────────────────
  secrets_kms_key_arn       = var.secrets_kms_key_arn
  secret_recovery_window_days = var.secret_recovery_window_days
  # Secret versions are intentionally not set here: the coordinator payload is
  # owned by the rotation workflow and the Venice key by deploy-time seeding.
  coordinator_secret_value = null
  venice_api_key           = null

  # ── Edge ─────────────────────────────────────────────────────────────────
  alb_subnet_ids             = var.alb_subnet_ids
  alb_certificate_arn        = var.alb_certificate_arn
  backend_port               = var.backend_port
  cloudfront_enabled         = var.cloudfront_enabled
  cloudfront_price_class     = var.cloudfront_price_class
  cloudfront_domain_name     = var.cloudfront_domain_name
  cloudfront_acm_certificate_arn = var.cloudfront_acm_certificate_arn

  tags = {
    Owner = "platform"
  }
}

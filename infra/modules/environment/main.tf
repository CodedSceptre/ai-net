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
}

locals {
  name_prefix = var.name_prefix != "" ? var.name_prefix : "ai-net-${var.env}"
  common_tags = merge(
    {
      Environment = var.env
      ManagedBy   = "terraform"
      Module      = "environment"
      Component   = "ai-net"
    },
    var.tags,
  )

  is_rds = var.database_engine == "rds"
}

# ── EKS node group ───────────────────────────────────────────────────────────

resource "aws_eks_node_group" "environment" {
  cluster_name    = var.eks_cluster_name
  node_group_name = "${local.name_prefix}-backend"
  node_role_arn   = var.node_role_arn
  subnet_ids      = var.node_subnet_ids
  instance_types  = var.node_instance_types
  disk_size       = var.node_disk_size_gb

  scaling_config {
    desired_size = var.node_desired_size
    min_size     = var.node_min_size
    max_size     = var.node_max_size
  }

  labels = merge(
    {
      env       = var.env
      workload  = "ai-net-backend"
    },
    var.node_labels,
  )

  tags = local.common_tags

  lifecycle {
    ignore_changes = [scaling_config[0].desired_size]
  }
}

# ── Database: SQLite PVC ─────────────────────────────────────────────────────

resource "kubernetes_namespace" "backend" {
  count = local.is_rds ? 0 : 1

  metadata {
    name = var.kubernetes_namespace

    labels = {
      env     = var.env
      managed = "terraform"
    }
  }
}

resource "kubernetes_persistent_volume_claim" "sqlite" {
  count = local.is_rds ? 0 : 1

  metadata {
    name      = "${local.name_prefix}-sqlite"
    namespace = kubernetes_namespace.backend[0].metadata[0].name
    labels    = local.common_tags
  }

  spec {
    access_modes       = ["ReadWriteOnce"]
    storage_class_name = var.sqlite_storage_class

    resources {
      requests = {
        storage = var.sqlite_storage_size
      }
    }
  }

  wait_until_bound = false
}

# ── Database: RDS ────────────────────────────────────────────────────────────

resource "random_password" "database" {
  count = local.is_rds ? 1 : 0

  length           = 24
  special          = true
  override_special = "!#%*?-_=+"
}

resource "aws_security_group" "database" {
  count = local.is_rds ? 1 : 0

  name        = "${local.name_prefix}-db"
  description = "Ingress for the ai-net ${var.env} database"
  vpc_id      = var.vpc_id

  ingress {
    description = "PostgreSQL from the node group subnets"
    from_port   = 5432
    to_port     = 5432
    protocol    = "tcp"
    cidr_blocks = var.database_security_group_ingress_cidrs
  }

  egress {
    description = "Allow all egress"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = local.common_tags
}

resource "aws_db_subnet_group" "environment" {
  count = local.is_rds ? 1 : 0

  name       = "${local.name_prefix}-db"
  subnet_ids = var.database_subnet_ids

  tags = local.common_tags
}

resource "aws_db_instance" "environment" {
  count = local.is_rds ? 1 : 0

  identifier     = "${local.name_prefix}-db"
  engine         = var.rds_engine
  engine_version = var.rds_engine_version
  instance_class = var.rds_instance_class

  allocated_storage = var.rds_allocated_storage_gb
  storage_type      = "gp3"
  storage_encrypted = true

  db_name  = var.rds_engine == "postgres" ? "ai_net" : null
  username = var.rds_username
  password = random_password.database[0].result

  db_subnet_group_name   = aws_db_subnet_group.environment[0].name
  vpc_security_group_ids = [aws_security_group.database[0].id]

  multi_az                   = var.env == "production"
  auto_minor_version_upgrade = true
  skip_final_snapshot        = var.env != "production"
  final_snapshot_identifier  = var.env == "production" ? "${local.name_prefix}-db-final" : null
  backup_retention_period    = var.env == "production" ? 7 : 1

  tags = local.common_tags
}

# ── Secrets Manager ──────────────────────────────────────────────────────────

resource "aws_secretsmanager_secret" "coordinator" {
  name                    = "${local.name_prefix}/coordinator"
  description             = "Rotated Stellar coordinator keypair (see docs/SECURITY_HARDENING.md)."
  kms_key_id              = var.secrets_kms_key_arn
  recovery_window_in_days = var.secret_recovery_window_days

  tags = local.common_tags
}

resource "aws_secretsmanager_secret_version" "coordinator" {
  count = var.coordinator_secret_value != null ? 1 : 0

  secret_id     = aws_secretsmanager_secret.coordinator.id
  secret_string = var.coordinator_secret_value
}

resource "aws_secretsmanager_secret" "venice" {
  name                    = "${local.name_prefix}/venice-api-key"
  description             = "Venice AI API key consumed by the backend."
  kms_key_id              = var.secrets_kms_key_arn
  recovery_window_in_days = var.secret_recovery_window_days

  tags = local.common_tags
}

resource "aws_secretsmanager_secret_version" "venice" {
  count = var.venice_api_key != null ? 1 : 0

  secret_id     = aws_secretsmanager_secret.venice.id
  secret_string = var.venice_api_key
}

resource "aws_secretsmanager_secret" "database" {
  count = local.is_rds ? 1 : 0

  name                    = "${local.name_prefix}/database"
  description             = "Master credentials for the ai-net ${var.env} database."
  kms_key_id              = var.secrets_kms_key_arn
  recovery_window_in_days = var.secret_recovery_window_days

  tags = local.common_tags
}

resource "aws_secretsmanager_secret_version" "database" {
  count = local.is_rds ? 1 : 0

  secret_id = aws_secretsmanager_secret.database[0].id
  secret_string = jsonencode({
    username = var.rds_username
    password = random_password.database[0].result
    host     = aws_db_instance.environment[0].address
    port     = aws_db_instance.environment[0].port
    dbname   = aws_db_instance.environment[0].db_name
  })
}

# ── ALB ─────────────────────────────────────────────────────────────────────

resource "aws_security_group" "alb" {
  name        = "${local.name_prefix}-alb"
  description = "Ingress for the ai-net ${var.env} application load balancer"
  vpc_id      = var.vpc_id

  ingress {
    description = "HTTP"
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = var.alb_ingress_cidrs
  }

  dynamic "ingress" {
    for_each = var.alb_certificate_arn != null ? [443] : []
    content {
      description = "HTTPS"
      from_port   = ingress.value
      to_port     = ingress.value
      protocol    = "tcp"
      cidr_blocks = var.alb_ingress_cidrs
    }
  }

  egress {
    description = "Allow all egress"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = local.common_tags
}

resource "aws_lb" "environment" {
  name               = "${local.name_prefix}-alb"
  internal           = var.alb_internal
  load_balancer_type = "application"
  security_groups    = [aws_security_group.alb.id]
  subnets            = var.alb_subnet_ids

  idle_timeout = var.alb_idle_timeout_seconds

  drop_invalid_header_fields = true

  tags = local.common_tags
}

resource "aws_lb_target_group" "backend" {
  name     = "${replace(local.name_prefix, "-", "")}-backend"
  port     = var.backend_port
  protocol = "HTTP"
  vpc_id   = var.vpc_id

  health_check {
    enabled             = true
    path                = "/health"
    port                = "traffic-port"
    protocol            = "HTTP"
    interval            = 15
    timeout             = 5
    healthy_threshold   = 2
    unhealthy_threshold = 3
    matcher             = "200"
  }

  deregistration_delay = 30

  tags = local.common_tags

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_lb_listener" "http" {
  load_balancer_arn = aws_lb.environment.arn
  port              = 80
  protocol          = "HTTP"

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.backend.arn
  }

  tags = local.common_tags
}

resource "aws_lb_listener" "https" {
  count = var.alb_certificate_arn != null ? 1 : 0

  load_balancer_arn = aws_lb.environment.arn
  port              = 443
  protocol          = "HTTPS"
  certificate_arn   = var.alb_certificate_arn
  ssl_policy         = "ELBSecurityPolicy-TLS13-1-2-2021-06"

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.backend.arn
  }

  tags = local.common_tags
}

# ── CloudFront ───────────────────────────────────────────────────────────────

resource "aws_cloudfront_distribution" "environment" {
  count = var.cloudfront_enabled ? 1 : 0

  enabled         = true
  is_ipv6_enabled = true
  comment         = "ai-net ${var.env} edge delivery"
  price_class     = var.cloudfront_price_class

  aliases = var.cloudfront_domain_name != "" ? [var.cloudfront_domain_name] : []

  origin {
    origin_id   = "${local.name_prefix}-alb"
    domain_name = aws_lb.environment.dns_name

    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "http-only"
      origin_ssl_protocols   = ["TLSv1.2"]
      origin_read_timeout    = 60
    }
  }

  default_cache_behavior {
    target_origin_id       = "${local.name_prefix}-alb"
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT"]
    cached_methods         = ["GET", "HEAD"]
    compress               = true

    forwarded_values {
      query_string = true

      cookies {
        forward = "none"
      }

      headers = [
        "Authorization",
        "Content-Type",
        "Origin",
        "X-Api-Version",
        "X-Request-Id",
      ]
    }

    default_ttl = var.cloudfront_default_ttl_seconds
    max_ttl     = var.cloudfront_default_ttl_seconds * 2
    min_ttl     = 0
  }

  viewer_certificate {
    cloudfront_default_certificate = var.cloudfront_acm_certificate_arn == null
    acm_certificate_arn            = var.cloudfront_acm_certificate_arn
    ssl_support_method              = var.cloudfront_acm_certificate_arn != null ? "sni-only" : null
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  tags = local.common_tags

  depends_on = [aws_lb_listener.http]
}

# Outputs of the reusable ai-net environment module.

output "environment" {
  description = "Normalized environment identifier (staging | production)."
  value       = var.env
}

output "node_group_name" {
  description = "Name of the EKS node group serving backend workloads."
  value       = aws_eks_node_group.environment.node_group_name
}

output "node_group_arn" {
  description = "ARN of the EKS node group."
  value       = aws_eks_node_group.environment.arn
}

output "kubernetes_namespace" {
  description = "Namespace hosting backend manifests (and the SQLite PVC)."
  value       = var.database_engine == "sqlite" ? kubernetes_namespace.backend[0].metadata[0].name : var.kubernetes_namespace
}

output "sqlite_pvc_name" {
  description = "PersistentVolumeClaim holding the SQLite database; empty in rds mode."
  value       = var.database_engine == "sqlite" ? kubernetes_persistent_volume_claim.sqlite[0].metadata[0].name : ""
}

output "database_endpoint" {
  description = "RDS endpoint; empty string in sqlite mode."
  value       = var.database_engine == "rds" ? aws_db_instance.environment[0].address : ""
}

output "database_secret_arn" {
  description = "Secrets Manager ARN holding database credentials; empty in sqlite mode."
  value       = var.database_engine == "rds" ? aws_secretsmanager_secret.database[0].arn : ""
}

output "coordinator_secret_arn" {
  description = "Secrets Manager ARN of the rotated coordinator keypair. Feed this to the backend via AWS_SECRETS_MANAGER_ARN."
  value       = aws_secretsmanager_secret.coordinator.arn
}

output "venice_secret_arn" {
  description = "Secrets Manager ARN of the Venice AI API key."
  value       = aws_secretsmanager_secret.venice.arn
}

output "alb_dns_name" {
  description = "DNS name of the application load balancer."
  value       = aws_lb.environment.dns_name
}

output "alb_target_group_arn" {
  description = "Target group the backend service registers into."
  value       = aws_lb_target_group.backend.arn
}

output "cloudfront_domain_name" {
  description = "CloudFront domain serving the environment; empty when disabled."
  value       = var.cloudfront_enabled ? aws_cloudfront_distribution.environment[0].domain_name : ""
}

output "common_tags" {
  description = "Tag set applied to every resource in the module."
  value       = merge({ Environment = var.env }, var.tags)
}

# Production sizing — the parity reference for infra/staging.tfvars.
#
#   terraform plan -var-file=production.tfvars

env = "production"
aws_region = "us-east-1"

eks_cluster_name = "ai-net-production"
node_role_arn = "arn:aws:iam::123456789012:role/ai-net-production-node"
node_subnet_ids = ["subnet-0proda", "subnet-0prodb", "subnet-0prodc"]
vpc_id = "vpc-0production"
alb_subnet_ids = ["subnet-0prodpuba", "subnet-0prodpubb", "subnet-0prodpubc"]
database_subnet_ids = ["subnet-0proda", "subnet-0prodb", "subnet-0prodc"]

database_engine = "rds"
rds_instance_class = "db.t4g.medium"
rds_allocated_storage_gb = 50

node_instance_types = ["m6i.large"]
node_desired_size = 3
node_min_size = 2
node_max_size = 6

sqlite_storage_size = "20Gi"
kubernetes_namespace = "ai-net"

secret_recovery_window_days = 30

cloudfront_enabled = true
cloudfront_price_class = "PriceClass_All"
cloudfront_domain_name = "api.ai-net.example"

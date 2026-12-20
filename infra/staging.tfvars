# Staging sizing: reduced instance sizes and replica counts on the exact same
# module used by production (see production.tfvars).
#
#   terraform plan -var-file=staging.tfvars

env = "staging"
aws_region = "us-east-1"

# Existing shared staging control plane.
eks_cluster_name = "ai-net-staging"
node_role_arn = "arn:aws:iam::123456789012:role/ai-net-staging-node"
node_subnet_ids = ["subnet-0staginga", "subnet-0stagingb"]
vpc_id = "vpc-0staging"
alb_subnet_ids = ["subnet-0stagingpuba", "subnet-0stagingpubb"]
database_subnet_ids = ["subnet-0staginga", "subnet-0stagingb"]

# Staging keeps the cheap local SQLite volume instead of RDS.
database_engine = "sqlite"
sqlite_storage_size = "10Gi"
kubernetes_namespace = "ai-net-staging"

# Reduced node group.
node_instance_types = ["t3.medium"]
node_desired_size = 1
node_min_size = 1
node_max_size = 2

# RDS inputs kept for parity; unused while database_engine = "sqlite".
rds_instance_class = "db.t4g.small"
rds_allocated_storage_gb = 20

# Secrets hygiene tuned for a disposable environment.
secret_recovery_window_days = 0

# Edge: cheapest price class, no custom domain in staging.
cloudfront_enabled = true
cloudfront_price_class = "PriceClass_100"
cloudfront_domain_name = ""

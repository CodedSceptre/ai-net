# Infrastructure (Terraform)

Reusable Terraform for the ai-net environments. A single module —
`modules/environment` — is parameterised by `env` (`staging` | `production`),
and every environment wires it from a thin root stack plus one tfvars file:

```
infra/
├── main.tf               # root stack: providers + module invocation
├── variables.tf          # root inputs (production-sized defaults)
├── staging.tfvars        # staging wiring with reduced instance sizes
├── production.tfvars     # production wiring (parity reference)
└── modules/environment/  # the shared environment module
    ├── main.tf           # resources
    ├── variables.tf      # module inputs
    └── outputs.tf        # module outputs
```

The EKS **control plane**, VPC and subnets are created upstream (shared
platform tooling); this stack owns the environment-facing slice: node group,
database, secrets, load balancing and edge delivery.

## What the module provisions

| Concern            | Resource(s)                                                              | Notes |
|--------------------|--------------------------------------------------------------------------|-------|
| EKS node group     | `aws_eks_node_group.environment`                                         | labels `env` + `workload=ai-net-backend`; autoscaling min/desired/max |
| Database (sqlite)  | `kubernetes_namespace.backend`, `kubernetes_persistent_volume_claim.sqlite` | default mode; GP3-backed PVC mounted at `/app/data` |
| Database (rds)     | `aws_db_subnet_group`, `aws_db_instance.environment`, `random_password.database`, `aws_security_group.database` | encrypted storage, multi-AZ in production, 7-day backups |
| Secrets Manager    | `aws_secretsmanager_secret` + optional `_version` for coordinator keypair, Venice API key, database credentials | coordinator secret versions are owned by the rotation workflow (`.github/workflows/rotate-stellar-coordinator-key.yml`), so the module deliberately passes `coordinator_secret_value = null` |
| ALB                | `aws_lb.environment`, `aws_lb_target_group.backend`, HTTP/HTTPS listeners | `/health` health check on the backend port; targets are registered by the AWS Load Balancer Controller from the Argo Rollout service |
| CloudFront         | `aws_cloudfront_distribution.environment`                                | ALB origin, API-shaped forwarded headers, price class configurable |

## Module inputs (selected)

| Input | Type | Default | Meaning |
|-------|------|---------|---------|
| `env` | string | — (required) | `staging` or `production`; validated |
| `name_prefix` | string | `ai-net-<env>` | resource naming |
| `eks_cluster_name` | string | — | existing cluster the node group joins |
| `node_role_arn` | string | — | worker node IAM role |
| `node_subnet_ids` | list(string) | — | private subnets for nodes |
| `node_instance_types` | list(string) | `["t3.medium"]` | staging default |
| `node_min_size` / `node_desired_size` / `node_max_size` | number | `1 / 2 / 3` | autoscaling bounds |
| `database_engine` | string | `sqlite` | `sqlite` (PVC) or `rds` |
| `vpc_id` | string | — | VPC for ALB/RDS |
| `database_subnet_ids` | list(string) | `[]` | required in `rds` mode |
| `rds_instance_class` | string | `db.t4g.small` | staging-sized default |
| `sqlite_storage_size` / `sqlite_storage_class` | string | `10Gi` / `gp3` | PVC sizing |
| `kubernetes_namespace` | string | `ai-net` | namespace for backend + PVC |
| `secrets_kms_key_arn` | string | `null` | optional CMK |
| `secret_recovery_window_days` | number | `7` | `0` in staging |
| `coordinator_secret_value` / `venice_api_key` | string (sensitive) | `null` | leave null to manage versions out-of-band |
| `alb_subnet_ids` / `alb_certificate_arn` / `alb_internal` | — | — | load-balancer placement and TLS |
| `backend_port` | number | `3000` | ALB target port |
| `cloudfront_enabled` / `cloudfront_price_class` / `cloudfront_domain_name` / `cloudfront_acm_certificate_arn` | — | `true / PriceClass_100 / "" / null` | edge delivery |
| `tags` | map(string) | `{}` | merged onto every resource |

## Module outputs

| Output | Meaning |
|--------|---------|
| `environment` | the validated env identifier |
| `node_group_name` / `node_group_arn` | EKS node group identity |
| `kubernetes_namespace` | namespace backend manifests deploy into |
| `sqlite_pvc_name` | SQLite PVC name; empty string in `rds` mode |
| `database_endpoint` | RDS address; empty string in `sqlite` mode |
| `database_secret_arn` | Secrets Manager ARN for DB credentials; empty in `sqlite` mode |
| `coordinator_secret_arn` | ARN for `AWS_SECRETS_MANAGER_ARN` (key rotation) |
| `venice_secret_arn` | ARN for the Venice API key |
| `alb_dns_name` / `alb_target_group_arn` | ingress identity |
| `cloudfront_domain_name` | edge hostname; empty when disabled |
| `common_tags` | tag set applied module-wide |

## Workflow

```bash
cd infra

# staging
terraform init -backend-config=backend/staging.hcl
terraform plan  -var-file=staging.tfvars

# production
terraform init -backend-config=backend/production.hcl
terraform plan -var-file=production.tfvars
```

Parity is enforced structurally: staging cannot drift from production because
both stacks instantiate the same module; only the tfvars differ.

### Keeping `terraform plan` diff-free against existing staging resources

The staging resources pre-date this stack, so on the first run import them
into the new state instead of recreating them:

```bash
terraform import -var-file=staging.tfvars \
  'module.environment.aws_eks_node_group.environment' \
  'ai-net-staging:ai-net-staging-backend'

terraform import -var-file=staging.tfvars \
  'module.environment.kubernetes_persistent_volume_claim.sqlite[0]' \
  'ai-net-staging/ai-net-staging-sqlite'

terraform import -var-file=staging.tfvars \
  'module.environment.aws_secretsmanager_secret.coordinator' \
  'arn:aws:secretsmanager:us-east-1:123456789012:secret:ai-net-staging/coordinator-AbCdEf'

terraform import -var-file=staging.tfvars \
  'module.environment.aws_secretsmanager_secret.venice' \
  'arn:aws:secretsmanager:us-east-1:123456789012:secret:ai-net-staging/venice-api-key-AbCdEf'

terraform import -var-file=staging.tfvars \
  'module.environment.aws_lb.environment' \
  'arn:aws:elasticloadbalancing:us-east-1:123456789012:loadbalancer/app/ai-net-staging-alb/0123456789abcdef'

terraform import -var-file=staging.tfvars \
  'module.environment.aws_lb_target_group.backend' \
  'arn:aws:elasticloadbalancing:us-east-1:123456789012:targetgroup/ainetstagingbackend/0123456789abcdef'

terraform import -var-file=staging.tfvars \
  'module.environment.aws_cloudfront_distribution.environment[0]' \
  'E2STAGINGDISTID'
```

After the import pass, `terraform plan -var-file=staging.tfvars` reports no
diff. Any residual diff is the signal to reconcile either the tfvars or the
module defaults — never to hand-edit the console.

Notes:

- Kubernetes-provider resources (namespace, PVC) are imported with the
  `<namespace>/<name>` form shown above.
- Secret *versions* are intentionally out of scope (rotation workflow owns
  them), which is why the module accepts `null` payload inputs.
- Node autoscaling performed by the cluster autoscaler is ignored via the
  `scaling_config[0].desired_size` lifecycle block so Karpenter-style
  adjustments do not surface as plan drift.

## Related documents

- `infra/argocd/` — Argo CD Application and canary Rollout definitions for
  the backend workload.
- `docs/SECURITY_HARDENING.md` — coordinator keypair rotation runbook.
- `docs/MONITORING_GUIDE.md` — Tempo tracing and Grafana dashboards.

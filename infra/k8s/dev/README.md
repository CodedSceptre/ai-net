# Local Dev Overlay

This overlay deploys a minimal version of ai-net to a local Kubernetes cluster (kind or minikube) for development against testnet.

## Prerequisites

| Tool | Minimum version | Install |
|------|----------------|---------|
| `kubectl` | 1.27+ | https://kubernetes.io/docs/tasks/tools/ |
| `helm` | 3.12+ | https://helm.sh/docs/intro/install/ |
| `kind` | 0.20+ | https://kind.sigs.k8s.io/docs/user/quick-start/ |
| `make` | 4.x | system package manager |

A local cluster must be running before applying the overlay. Create one with:

```bash
kind create cluster --name ai-net-dev
```

Or with minikube:

```bash
minikube start --cpus 2 --memory 4096
```

## Image Loading

The dev overlay uses `pullPolicy: Never`, so images must be pre-loaded into the cluster:

```bash
# Build images
docker build -t ai-net-backend:dev -f backend/Dockerfile .
docker build -t ai-net-frontend:dev -f frontend/Dockerfile .

# Load into kind
kind load docker-image ai-net-backend:dev --name ai-net-dev
kind load docker-image ai-net-frontend:dev --name ai-net-dev

# Or into minikube
minikube image load ai-net-backend:dev
minikube image load ai-net-frontend:dev
```

## Usage

```bash
# Start the dev cluster
make dev-up

# Check status
make dev-status

# Tear down
make dev-down
```

## Service Endpoints

| Service | URL |
|---------|-----|
| Backend API | http://localhost:30300 |
| Frontend | http://localhost:30173 |

## Configuration

The dev overlay uses Stellar **testnet** by default:

| Setting | Value |
|---------|-------|
| `STELLAR_NETWORK` | `testnet` |
| `STELLAR_HORIZON_URL` | `https://horizon-testnet.stellar.org` |
| `STELLAR_RPC_URL` | `https://soroban-testnet.stellar.org` |
| `REDIS_URL` | `redis://redis.dev.svc.cluster.local:6379` (in-cluster) |

To set the Venice AI key:

```bash
make dev-up  # then patch with:
kubectl set env deployment/ai-net-backend-dev-backend \
  VENICE_API_KEY=your_key \
  -n backend
```

Or pass it at deploy time:

```bash
helm upgrade --install ai-net-backend-dev ./infra/k8s/helm/charts/backend \
  -f infra/k8s/helm/charts/backend/values.yaml \
  -f infra/k8s/helm/charts/backend/values-dev.yaml \
  --set env.VENICE_API_KEY=your_key \
  --namespace backend
```

## What runs in this overlay

| Component | Replicas | Notes |
|-----------|----------|-------|
| Backend | 1 | NodePort 30300 |
| Frontend | 1 | NodePort 30173 |
| Redis | 1 | No persistence, dev namespace |

HPA and PDB are disabled (single replica is intentional for local dev).

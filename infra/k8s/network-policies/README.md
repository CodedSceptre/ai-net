# Kubernetes Network Policies — `ai-net`

This directory contains NetworkPolicy manifests that restrict pod-to-pod traffic in the `ai-net` namespace to only the declared paths. All policies are additive allowances on top of a blanket deny-all baseline.

## Policy overview

| File                        | Selector        | What it allows                                                                                                                                                 |
| --------------------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `default-deny.yaml`         | all pods        | Denies all ingress and egress by default                                                                                                                       |
| `backend.yaml`              | `app: backend`  | Ingress from `app: frontend` and `ingress-nginx` on port 3000; egress to postgres (5432), redis (6379), DNS, and port 443/80 for Stellar Horizon and Venice AI |
| `frontend.yaml`             | `app: frontend` | Ingress from `ingress-nginx` on ports 5173/80; egress to backend (3000), DNS, and HTTPS for CDN assets                                                         |
| `database.yaml`             | `app: postgres` | Ingress from backend only (5432); DNS-only egress                                                                                                              |
| `redis-network-policy.yaml` | `app: redis`    | Ingress from backend only (6379); DNS-only egress                                                                                                              |

## Traffic model

```
Internet
   │
   ▼
ingress-nginx (ingress controller)
   │
   ├──▶ frontend (port 5173/80)
   │        │
   │        └──▶ backend (port 3000)
   │                 │
   │                 ├──▶ postgres (port 5432)
   │                 ├──▶ redis    (port 6379)
   │                 ├──▶ Stellar Horizon (HTTPS 443 / HTTP 80)
   │                 └──▶ Venice AI       (HTTPS 443)
   │
   └──▶ backend (port 3000)  ← direct API path via ingress
```

## Applying the policies

```bash
kubectl apply -f infra/k8s/network-policies/
```

Apply `default-deny.yaml` first if you need deterministic ordering, though Kubernetes NetworkPolicy evaluation is non-ordered and purely additive.

## CI validation

Every PR or push that touches `infra/k8s/**` runs [kube-linter](https://github.com/stackrox/kube-linter) via `.github/workflows/kube-linter.yml`. Results are uploaded as SARIF to GitHub Security. The kube-linter config lives at `.kube-linter.yaml` in the repo root and suppresses checks that do not apply to NetworkPolicy resources (liveness probes, resource limits, etc.).

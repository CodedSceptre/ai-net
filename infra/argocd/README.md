# Argo CD / Argo Rollouts — backend canary strategy

`infra/argocd/backend-app.yaml` deploys the backend through an Argo CD
Application whose path (`infra/k8s/backend`) contains:

| File | Kind | Purpose |
|------|------|---------|
| `../k8s/backend/rollout.yaml` | `Rollout` | Replaces the backend `Deployment`; owns the pod template, probes and env |
| `../k8s/backend/services.yaml` | `Service` | `ai-net-backend-stable` and `ai-net-backend-canary` |
| `../k8s/backend/analysis-template.yaml` | `AnalysisTemplate` | Prometheus-driven gate between canary steps |

## Promotion pipeline

```
10% canary ─ pause 5m ─ analysis ─ 30% ─ pause 5m ─ analysis ─ 60% ─ pause 5m ─ analysis ─ 100%
```

- Weights are applied per step (`setWeight`); stable/canary services receive
  the rollout-managed pod sets, and the ALB target groups route accordingly.
- Each 5-minute pause is followed by an `analysis` run of
  `backend-canary-analysis`.

## Analysis & automatic rollback

The template runs two Prometheus metrics for the canary slice
(`rollouts_role="canary"`, `service="ai-net-backend"`):

1. **HTTP 5xx error rate**
   `sum(rate(http_requests_total{...,status=~"5.."}[2m])) / clamp_min(total, 1)`
   → must stay **≤ 1%**.
2. **p99 latency**
   `histogram_quantile(0.99, sum(rate(http_request_duration_seconds_bucket{...}[5m])) by (le))`
   → must stay **< 500 ms** (0.5 s).

`failureLimit: 0` means the first breached measurement fails the analysis.
A failed analysis aborts the Rollout: Argo Rollouts scales the canary
ReplicaSet to zero (`abortScaleDownDelaySeconds: 30`) and keeps traffic on the
stable revision — the automatic rollback. Slack is notified through the
`on-rollout-degraded` trigger (`notifications/slack.yaml`).

## Rollout status surfaces

- **Argo CD UI**: Applications → `ai-net-backend` shows the Rollout object;
  its resource tree lists stable and canary ReplicaSets with live weights.
  Direct view: `kubectl argo rollouts get rollout ai-net-backend -n ai-net --watch`.
- **Slack**: progress and degraded/abort notifications via the templates in
  `notifications/slack.yaml`.

## First-time adoption

1. Install the Argo Rollouts controller in the cluster
   (`kubectl apply -n argocd -f https://github.com/argoproj/argo-rollouts/releases/latest/download/install.yaml`).
2. Delete the legacy `ai-net-backend` Deployment manifest from Git; the Rollout
   uses the identical name/labels/selector, so existing pods are adopted.
3. Apply the Application: `kubectl apply -f infra/argocd/backend-app.yaml`.
4. Seed the Slack bot token in `argocd-notifications-secret` and subscribe the
   on-call channel to the `ai-net-backend` application.

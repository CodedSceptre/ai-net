# ai-net Backend Helm Chart

This chart deploys the ai-net backend API server.

## Scaling Knobs

### Horizontal Pod Autoscaler (HPA)

Controlled via `values.yaml` under `autoscaling`:

| Key | Default | Purpose |
|-----|---------|---------|
| `autoscaling.enabled` | `true` | Enable or disable HPA |
| `autoscaling.minReplicas` | `2` | Minimum replicas (HA floor — never go below 2) |
| `autoscaling.maxReplicas` | `10` | Maximum replicas (cost ceiling) |
| `autoscaling.targetCPUUtilizationPercentage` | `70` | CPU utilization target across all pods |

**Scale-up behavior:** 2 new pods per 30 seconds with no stabilization delay, so the deployment reacts to sudden traffic spikes in under a minute.

**Scale-down behavior:** 1 pod per 60 seconds with a 3-minute stabilization window to prevent flapping after short bursts.

**Custom metrics (optional):** The HPA template supports a `customMetrics` list for queue-depth or external metrics. Wire these via a Prometheus Adapter or [KEDA](https://keda.sh) for queue-driven scaling.

### Pod Disruption Budget (PDB)

Controlled via `podDisruptionBudget.minAvailable` (default `1`).

This ensures at least 1 replica serves traffic during voluntary disruptions — node drains, cluster upgrades, or Helm rollouts. With `minReplicas: 2` this means rolling updates proceed one pod at a time.

**Increase `minAvailable` to `2`** in the production overlay if zero-downtime during upgrades is a hard requirement.

### Resource Requests and Limits

| Resource | Request | Limit | Rationale |
|----------|---------|-------|-----------|
| CPU | `100m` | `500m` | p99 CPU ~180m at 500 req/s; 500m absorbs synchronous bursts |
| Memory | `256Mi` | `512Mi` | p99 RSS ~220 MiB; 512Mi leaves 10% headroom before OOMKill |

Tune these in your environment overlay after profiling under realistic load.

## Environment Overlays

Override any value in an environment-specific `values-<env>.yaml` file:

```yaml
# values-prod.yaml
autoscaling:
  minReplicas: 3
  maxReplicas: 20
podDisruptionBudget:
  minAvailable: 2
resources:
  requests:
    cpu: 200m
    memory: 384Mi
  limits:
    cpu: 1000m
    memory: 768Mi
```

Apply with:
```bash
helm upgrade --install ai-net-backend ./charts/backend \
  -f values.yaml \
  -f values-prod.yaml
```

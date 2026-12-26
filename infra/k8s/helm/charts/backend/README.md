# ai-net Backend Helm Chart

Helm chart for deploying the **ai-net** coordinator and API backend on Kubernetes with horizontal autoscaling, disruption protection, and benchmark-calibrated resource bounds.

## Prerequisites

- Kubernetes `>= 1.25` (`autoscaling/v2` and `policy/v1` APIs)
- Helm `>= 3.12`
- [`metrics-server`](https://github.com/kubernetes-sigs/metrics-server) installed in the cluster for CPU/memory HPA metrics
- *(Optional)* [`prometheus-adapter`](https://github.com/kubernetes-sigs/prometheus-adapter) configured to expose `ai_net_task_queue_depth` via the `custom.metrics.k8s.io` API if enabling queue-depth autoscaling

## Scaling Behavior

### Horizontal Pod Autoscaler (HPA)

Autoscaling is **enabled by default** (`autoscaling.enabled: true`) via `templates/hpa.yaml` (`autoscaling/v2`):

- **Replica bounds**: `minReplicas: 2` (ensures high availability across nodes/zones and satisfies the default PDB) up to `maxReplicas: 10` (aligned with `templates/resourcequota.yaml`).
- **CPU target**: Scales out when average CPU utilization across backend pods exceeds **70%** of the `200m` CPU request (`140m` sustained per pod).
- **Memory target**: Scales out when average memory utilization exceeds **80%** of the `256Mi` memory request (`~205Mi` per pod). Set `autoscaling.targetMemoryUtilizationPercentage: null` to scale strictly on CPU.
- **Optional custom queue-depth metric**: When `autoscaling.customMetrics.queueDepth.enabled: true`, the HPA also evaluates the `Pods` metric `ai_net_task_queue_depth` against `targetAverageValue` (default `"20"` pending tasks per pod). Kubernetes computes the desired replica count for each configured metric and picks the largest value, allowing rapid scale-out during LLM task surges even before CPU spikes.
- **Stabilization & anti-flapping (`autoscaling.behavior`)**:
  - **Scale-up**: 30-second stabilization window; allows doubling pods (`100%`) or adding `2` pods per 60 seconds (`selectPolicy: Max`) to absorb sudden traffic spikes.
  - **Scale-down**: 300-second (5-minute) stabilization window; removes at most `25%` of pods per 60 seconds (`selectPolicy: Min`) to avoid thrashing between intermittent task batches.

### PodDisruptionBudget (PDB)

Both the backend and frontend charts apply a `policy/v1` `PodDisruptionBudget` (`templates/pdb.yaml`):

- Enabled by default (`podDisruptionBudget.enabled: true`) with `minAvailable: 1`.
- Guarantees at least one Ready pod remains available during voluntary disruptions such as `kubectl drain`, node pool upgrades, or Cluster Autoscaler consolidations.
- Keep `autoscaling.minReplicas` (or `replicaCount`) at `>= 2` whenever `minAvailable: 1` is active; setting `replicaCount: 1` with `minAvailable: 1` will block node drains until the budget is relaxed.
- To switch to a max-unavailable policy (for example, `maxUnavailable: "25%"`), set `podDisruptionBudget.maxUnavailable` in values.

### Resource Requests, Limits, and Benchmark Rationale

Requests and limits in `values.yaml` are calibrated against k6 load benchmarks (`tests/load`, 1,000 req/s agent discovery + concurrent coordinator DAG orchestration):

| Container | Resource | Request | Limit | Rationale |
| --- | --- | --- | --- | --- |
| `backend` | CPU | `200m` | `1000m` | Idle ~25m; sustained 100 req/s/pod ~150m; burst orchestration ~750m. At `maxReplicas: 10`, total requests (`2` CPU) and limits (`10` CPU) fit within `templates/resourcequota.yaml`. |
| `backend` | Memory | `256Mi` | `512Mi` | Idle Node.js + Express + SQLite/WS ~120Mi; sustained ~180Mi; p99 burst ~380Mi. At `maxReplicas: 10`, total requests (`2.5Gi`) and limits (`5Gi`) remain below the `4Gi`/`10Gi` namespace ResourceQuota. |
| `frontend` | CPU | `50m` | `250m` | Static SPA asset serving with low CPU overhead; fits the frontend `500m`/`2500m` ResourceQuota. |
| `frontend` | Memory | `128Mi` | `256Mi` | Static bundle serving and reverse-proxy buffers; fits the frontend `1Gi`/`2560Mi` ResourceQuota. |

## Configuration & Tuning Knobs

| Parameter | Default | Description |
| --- | --- | --- |
| `namespace` | `backend` | Target Kubernetes namespace |
| `replicaCount` | `2` | Static replica count (ignored when `autoscaling.enabled` is `true`) |
| `image.repository` | `ghcr.io/codedSceptre/ai-net/backend` | Container image repository |
| `image.tag` | `"latest"` | Container image tag (auto-updated by GitOps workflow) |
| `resources.requests.cpu` | `"200m"` | Guaranteed CPU per backend pod (baseline for HPA CPU %) |
| `resources.requests.memory` | `"256Mi"` | Guaranteed memory per backend pod (baseline for HPA memory %) |
| `resources.limits.cpu` | `"1000m"` | Maximum CPU per backend pod |
| `resources.limits.memory` | `"512Mi"` | Maximum memory per backend pod before OOMKill |
| `autoscaling.enabled` | `true` | Enable `HorizontalPodAutoscaler` (`autoscaling/v2`) |
| `autoscaling.minReplicas` | `2` | Minimum backend pod count |
| `autoscaling.maxReplicas` | `10` | Maximum backend pod count (align with `ResourceQuota`) |
| `autoscaling.targetCPUUtilizationPercentage` | `70` | Average CPU utilization target (%) |
| `autoscaling.targetMemoryUtilizationPercentage` | `80` | Average memory utilization target (%); set `null` to disable |
| `autoscaling.customMetrics.queueDepth.enabled` | `false` | Enable custom queue-depth metric scaling |
| `autoscaling.customMetrics.queueDepth.metricName` | `ai_net_task_queue_depth` | Prometheus custom metric name exported via `prometheus-adapter` |
| `autoscaling.customMetrics.queueDepth.targetAverageValue` | `"20"` | Target average pending tasks per pod |
| `autoscaling.behavior.scaleUp.stabilizationWindowSeconds` | `30` | Cooldown window before applying scale-up recommendations |
| `autoscaling.behavior.scaleDown.stabilizationWindowSeconds` | `300` | Cooldown window before scaling pods down |
| `podDisruptionBudget.enabled` | `true` | Enable `PodDisruptionBudget` (`policy/v1`) |
| `podDisruptionBudget.minAvailable` | `1` | Minimum pods that must stay Ready during voluntary disruptions |
| `podDisruptionBudget.maxUnavailable` | *(unset)* | Optional alternative to `minAvailable` |

## Usage Examples

### Default installation (CPU + memory HPA and PDB enabled)

```bash
helm upgrade --install ai-net-backend infra/k8s/helm/charts/backend \
  --namespace backend \
  --create-namespace
```

### Enable custom queue-depth autoscaling

```bash
helm upgrade --install ai-net-backend infra/k8s/helm/charts/backend \
  --namespace backend \
  --set autoscaling.customMetrics.queueDepth.enabled=true \
  --set autoscaling.customMetrics.queueDepth.targetAverageValue="15" \
  --set autoscaling.maxReplicas=15
```

> **Note:** When raising `autoscaling.maxReplicas` above `10`, increase the `hard` limits in `templates/resourcequota.yaml` proportionally so new pods are not blocked by namespace quota exhaustion.

### Render manifests locally without deploying

```bash
helm template ai-net-backend infra/k8s/helm/charts/backend
```

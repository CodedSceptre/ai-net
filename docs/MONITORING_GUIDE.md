# Monitoring Guide

This guide covers the ai-net observability stack: Prometheus metrics, AlertManager routing, Grafana dashboards, and alert runbooks.

## Stack Overview

| Service      | URL (local)           | Purpose                               |
| ------------ | --------------------- | ------------------------------------- |
| Prometheus   | http://localhost:9090 | Metrics collection and alerting rules |
| AlertManager | http://localhost:9093 | Alert routing and notification        |
| Grafana      | http://localhost:3001 | Dashboards and visualisation          |

Start the full monitoring stack:

```bash
docker compose --profile monitoring up
```

## Configuration

### Environment Variables

| Variable            | Description                                   | Required         |
| ------------------- | --------------------------------------------- | ---------------- |
| `SLACK_WEBHOOK_URL` | Slack Incoming Webhook URL for #ai-net-alerts | Yes (for alerts) |

Create a Slack Incoming Webhook at https://api.slack.com/apps and set:

```bash
export SLACK_WEBHOOK_URL="https://hooks.slack.com/services/T.../B.../..."
docker compose --profile monitoring up
```

### Files

| File                                       | Purpose                                  |
| ------------------------------------------ | ---------------------------------------- |
| `monitoring/prometheus.yml`                | Prometheus scrape and evaluation config  |
| `monitoring/alert-rules.yml`               | General operational alert rules          |
| `monitoring/alertmanager/rules.yml`        | SLO-specific alert rules                 |
| `monitoring/alertmanager/alertmanager.yml` | AlertManager routing and receiver config |

## SLO Alerts

### SLO: HTTP Error Rate

**Alert:** `SLOHttpErrorRateBreached`
**Threshold:** HTTP 5xx responses > 1 % of total requests over 5 minutes

#### Runbook {#slo-http-error-rate}

1. Check recent backend logs for unhandled exceptions:
   ```bash
   docker compose logs backend --tail=200 | grep -i "error\|exception\|5[0-9][0-9]"
   ```
2. Inspect the Prometheus query directly:
   ```promql
   sum(rate(http_requests_total{status=~"5.."}[5m])) / sum(rate(http_requests_total[5m]))
   ```
3. Check Venice AI connectivity (a downstream error storm often causes 5xx spikes):
   ```bash
   curl -sf https://api.venice.ai/health || echo "Venice AI unreachable"
   ```
4. If errors are localised to one endpoint, consider a feature flag or rate limit.
5. Roll back the last deployment if errors started after a deploy:
   ```bash
   cat staging/ROLLBACK.md
   ```

---

### SLO: p99 Latency

**Alert:** `SLOHttpLatencyP99Breached`
**Threshold:** p99 HTTP latency > 500 ms over 5 minutes

#### Runbook {#slo-latency}

1. Identify the slow endpoints using the Grafana dashboard (http://localhost:3001).
2. Check database query performance:
   ```promql
   histogram_quantile(0.99, rate(http_request_duration_seconds_bucket[5m])) by (route)
   ```
3. Check Redis latency — a slow cache can cascade into slow API responses.
4. Look for GC pressure in Node.js heap metrics (`ainet_process_memory_heap_used_bytes`).
5. If latency is on Stellar Horizon calls, verify Horizon connectivity and check the circuit-breaker state.

---

### SLO: Task Queue Depth

**Alert:** `SLOTaskQueueDepthBreached`
**Threshold:** `ainet_queue_pending` > 100 for 5 minutes

**Alert:** `SLOTaskQueueDepthCritical`
**Threshold:** `ainet_queue_pending` > 500 for 2 minutes

#### Runbook {#slo-queue-depth}

1. Check the number of active task workers and whether they are processing:
   ```promql
   ainet_queue_active
   ainet_queue_waiting
   ```
2. Check for stalled or hung tasks:
   ```bash
   docker compose logs backend --tail=100 | grep -i "task\|queue\|worker"
   ```
3. If workers are idle but the queue is full, the coordinator may have crashed — restart it:
   ```bash
   docker compose restart backend
   ```
4. For the Critical alert (> 500), consider temporarily throttling task submission at the API layer.

---

## Adding New Alerts

1. Add the alert rule to `monitoring/alertmanager/rules.yml` (SLO alerts) or `monitoring/alert-rules.yml` (operational alerts).
2. Include a `runbook_url` annotation pointing to a new section in this document.
3. Reload Prometheus: `curl -X POST http://localhost:9090/-/reload`
4. Verify the rule appears at http://localhost:9090/rules.

## References

- [Prometheus alerting docs](https://prometheus.io/docs/alerting/latest/overview/)
- [AlertManager configuration](https://prometheus.io/docs/alerting/latest/configuration/)
- [Slack Incoming Webhooks](https://api.slack.com/messaging/webhooks)

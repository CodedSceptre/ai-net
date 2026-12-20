# Monitoring & Tracing Guide

This guide covers the observability stack shipped in the repository:

| Component   | Location                                              | Purpose                                        |
|-------------|-------------------------------------------------------|------------------------------------------------|
| Tempo       | `monitoring/tempo/tempo.yml`, `docker-compose.yml`    | Distributed trace collection (OTLP ingest)     |
| Grafana     | `monitoring/grafana/`                                 | Provisioned Tempo datasource + trace dashboard |
| Backend     | `backend/src/telemetry/`                              | OTel auto-instrumentation + OTLP export        |
| Prometheus  | `backend/src/services/prometheus.ts` (`/metrics`)     | Backend operational metrics                    |

## 1. Run the stack locally

```bash
# Tempo (OTLP 4317/4318, query API 3200), Grafana (http://localhost:3001)
# and the backend wiring are all part of the compose project.
docker compose up --build
```

The compose project starts:

- `tempo` — single-binary Tempo, config mounted from `monitoring/tempo/tempo.yml`.
  Ports: **4317** (OTLP gRPC), **4318** (OTLP HTTP), **3200** (query API/UI).
- `grafana` — provisioned from `monitoring/grafana/provisioning`, listening on
  host port **3001** (3000 is taken by the backend). Anonymous admin login is
  enabled for local runs.
- `backend` — exports traces to `http://tempo:4318` through
  `OTEL_EXPORTER_OTLP_ENDPOINT`.

## 2. How backend traces are produced

`backend/src/index.ts` imports `backend/src/telemetry/startup.ts` **first**, so
`@opentelemetry/sdk-node` with `getNodeAutoInstrumentations()` registers
instrumentations for `http`, `express`, `undici` (outbound fetch), `net`,
`dns` and the runtime before any of those modules are cached. The exporter is
OTLP/HTTP (`@opentelemetry/exporter-trace-otlp-http`) configured purely from
the environment:

| Variable                              | Meaning                                                     |
|---------------------------------------|-------------------------------------------------------------|
| `OTEL_EXPORTER_OTLP_ENDPOINT`         | OTLP base endpoint, e.g. `http://tempo:4318`; `/v1/traces` is appended |
| `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`  | Full trace endpoint override                                |
| `OTEL_SERVICE_NAME`                   | `resource.service.name` attribute (default `ai-net-backend`) |
| `OTEL_TRACING_ENABLED`               | `false` disables tracing even when an endpoint is present    |

When no endpoint is configured (plain `npm run dev` without compose), tracing is
a no-op and the server logs a single debug line — unit tests never start an
exporter.

## 3. Generate a trace

```bash
# List agents (creates a server span for GET /api/agents)
curl -s http://localhost:3000/api/agents | jq .

# Submit a task — one end-to-end trace covering HTTP ingest, queue job,
# agent dispatch and payment release spans.
curl -s -X POST http://localhost:3000/api/tasks \
  -H 'content-type: application/json' \
  -d '{"prompt":"Summarize the Tempo docs","agentType":"coding","maxCost":10}' | jq .
```

## 4. Query traces

### 4.1 Grafana dashboard (pre-built)

Open <http://localhost:3001/d/ai-net-traces> (or Dashboards → ai-net →
**ai-net — End-to-End Request Traces**). The dashboard ships in
`monitoring/grafana/dashboards/ai-net-traces.json` and contains four panels:

1. **Slow requests (> 500 ms)** — `{ resource.service.name = "ai-net-backend" && duration > 500ms }`
2. **Errored requests** — `{ resource.service.name = "ai-net-backend" && status = error }`
3. **Task submission pipeline traces** — `{ resource.service.name = "ai-net-backend" && name =~ "POST /api/tasks.*" }`
4. **Traces carrying ai-net request ID** — spans tagged with the backend's request/correlation identifier.

Click any row to expand the trace waterfall: the parent `POST /api/tasks`
server span is followed by child spans for outbound agent dispatch calls
(`undici` instrumentation) and DB/job-store activity.

### 4.2 Grafana Explore (TraceQL)

Explore → datasource **Tempo** → **TraceQL**. Useful queries:

```traceql
# Every backend trace from the last time range
{ resource.service.name = "ai-net-backend" }

# Task creation endpoints only
{ resource.service.name = "ai-net-backend" && name =~ "POST /api/tasks.*" }

# Agent registry reads
{ resource.service.name = "ai-net-backend" && name =~ "GET /api/agents.*" }

# Slow calls, any unit among ms/s/m
{ resource.service.name = "ai-net-backend" && duration > 500ms }

# Failures surfaced by the HTTP instrumentation (http.status_code)
{ resource.service.name = "ai-net-backend" && span.http.status_code >= 500 }

# Structural search: traces whose server span has an error-status child
{ resource.service.name = "ai-net-backend" && status = error }
```

To open a specific trace by ID (e.g. copied from a backend log line):

```
Explore → Tempo → TraceID: <hex trace id>
```

### 4.3 Tempo HTTP API

The query API is exposed on port 3200 and is handy for scripted checks:

```bash
# Recent traces for the backend service
curl -s 'http://localhost:3200/api/search?tags=service.name%3Dai-net-backend&limit=20' | jq .

# Search by span name
curl -s 'http://localhost:3200/api/search?q=name%3D%22POST%20%2Fapi%2Ftasks%22&limit=20' | jq .

# Fetch a single trace by ID
curl -s 'http://localhost:3200/api/traces/<trace-id>' | jq .
```

## 5. Correlating traces with logs and metrics

- The request-id middleware (`backend/src/api/middleware/requestId.ts`) puts the
  request identifier on every response and log line; the same identifier is
  exported as the `ai-net.request_id` span attribute, so a slow trace found in
  the dashboard can be grepped from backend logs directly.
- `/metrics` (Prometheus format) exposes counters and latency summaries for the
  same HTTP routes that appear as spans; dashboards can jump from a latency
  spike to the offending traces using the request ID above.

## 6. Troubleshooting

| Symptom | Fix |
|---------|-----|
| No traces in Tempo | Check `OTEL_EXPORTER_OTLP_ENDPOINT` resolves from inside the backend container (`http://tempo:4318`, not `localhost`). |
| `4318` connection refused | Tempo not healthy yet — `docker compose ps tempo`; the backend waits for the Tempo healthcheck. |
| Dashboard missing | Provisioning folder must be mounted read-only at `/etc/grafana/provisioning`; verify with `docker compose logs grafana`. |
| Traces for other services missing | Only the backend is instrumented today; set `OTEL_SERVICE_NAME` per deployment to distinguish staging from production. |

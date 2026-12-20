/**
 * OpenTelemetry bootstrap for the ai-net backend.
 *
 * Wraps `@opentelemetry/sdk-node` with an idempotent, side-effect-free API so
 * unit tests can exercise the configuration logic without starting a real
 * exporter. The live entry point (`src/telemetry/startup.ts`) calls
 * `startTracing()` at module load, before any Express/undici/http module is
 * required, which is what lets the auto-instrumentations patch those modules.
 *
 * Configuration is environment driven (W3C OTLP semantics):
 *
 * | Variable                          | Meaning                                   |
 * |-----------------------------------|-------------------------------------------|
 * | `OTEL_EXPORTER_OTLP_ENDPOINT`     | OTLP HTTP base endpoint (e.g. Tempo)     |
 * | `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` | Full trace endpoint (overrides base)   |
 * | `OTEL_SERVICE_NAME`               | Resource `service.name` attribute         |
 * | `OTEL_TRACING_ENABLED`            | Set `false` to hard-disable tracing       |
 *
 * The OTLP/HTTP trace exporter expects the complete URL including the
 * `/v1/traces` suffix; when only the base endpoint is provided (the common
 * Tempo docker-compose setup) we append it.
 */

import { NodeSDK } from "@opentelemetry/sdk-node";
import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";

const DEFAULT_SERVICE_NAME = "ai-net-backend";
const DEFAULT_OTLP_TRACES_PATH = "/v1/traces";

let activeSdk: NodeSDK | null = null;

export interface TracingOptions {
  /** Explicit OTLP trace endpoint. Defaults to the OTEL_* environment. */
  endpoint?: string;
  /** Resource `service.name`. Defaults to OTEL_SERVICE_NAME. */
  serviceName?: string;
}

/** Resolve the effective OTLP trace endpoint from options + environment. */
export function resolveTraceEndpoint(endpoint?: string): string | null {
  const explicit =
    endpoint ??
    process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT ??
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
  if (!explicit) return null;

  return /\/v1\/traces$/.test(explicit) ? explicit : `${explicit}${DEFAULT_OTLP_TRACES_PATH}`;
}

/** True when tracing should start: enabled by default, requires an endpoint. */
export function isTracingEnabled(endpoint?: string): boolean {
  if (process.env.OTEL_TRACING_ENABLED === "false") return false;
  return resolveTraceEndpoint(endpoint) !== null;
}

/**
 * Register OTLP/HTTP trace export with Tempo and start auto-instrumentation.
 *
 * @returns the started `NodeSDK`, or `null` when tracing is disabled (no
 *          endpoint configured — e.g. local dev without a collector).
 */
export function startTracing(options: TracingOptions = {}): NodeSDK | null {
  const endpoint = resolveTraceEndpoint(options.endpoint);
  if (!endpoint || process.env.OTEL_TRACING_ENABLED === "false") return null;
  if (activeSdk) return activeSdk;

  const sdk = new NodeSDK({
    serviceName: options.serviceName ?? process.env.OTEL_SERVICE_NAME ?? DEFAULT_SERVICE_NAME,
    traceExporter: new OTLPTraceExporter({ url: endpoint }),
    instrumentations: [getNodeAutoInstrumentations()],
  });

  sdk.start();
  activeSdk = sdk;
  return sdk;
}

/** Flush and shut down tracing. Safe to call when never started. */
export async function stopTracing(): Promise<void> {
  const sdk = activeSdk;
  activeSdk = null;
  if (!sdk) return;
  await sdk.shutdown();
}

/** Test seam: forget any started SDK without shutting it down. */
export function resetTracingForTests(): void {
  activeSdk = null;
}

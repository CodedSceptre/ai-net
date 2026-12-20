/**
 * Side-effect entry point for OpenTelemetry.
 *
 * `src/index.ts` imports this module FIRST (before `./api/app`, `./agents`,
 * `./registry/sync`, …) so that `startTracing()` registers the
 * auto-instrumentations before Node caches the http/express/undici modules
 * they patch. Unit tests never import this file, keeping suites fast and
 * collector-free.
 */

import { createLogger } from "../utils/logger";
import { isTracingEnabled, startTracing } from "./otel";

const logger = createLogger({ module: "telemetry" });

const sdk = startTracing();

if (sdk) {
  logger.info({ service: process.env.OTEL_SERVICE_NAME ?? "ai-net-backend" }, "otel tracing started");
} else if (isTracingEnabled()) {
  logger.warn("otel tracing enabled but failed to start");
} else {
  logger.debug("otel tracing disabled (no OTEL_EXPORTER_OTLP_ENDPOINT configured)");
}

export { sdk };

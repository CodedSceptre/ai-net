/**
 * Unit tests for the OTel → Tempo tracing bootstrap
 * (backend/src/telemetry/otel.ts).
 *
 * All OpenTelemetry SDK modules are mocked so the suite asserts the wiring
 * (endpoint resolution, service name, exporter URL, shutdown) without ever
 * opening a socket or patching the Node runtime.
 */

const NodeSDK = jest.fn();
const OTLPTraceExporter = jest.fn();
const getNodeAutoInstrumentations = jest.fn();

jest.mock("@opentelemetry/sdk-node", () => ({
  NodeSDK: (...args: unknown[]) => NodeSDK(...args),
}));
jest.mock("@opentelemetry/exporter-trace-otlp-http", () => ({
  OTLPTraceExporter: (...args: unknown[]) => OTLPTraceExporter(...args),
}));
jest.mock("@opentelemetry/auto-instrumentations-node", () => ({
  getNodeAutoInstrumentations: (...args: unknown[]) => getNodeAutoInstrumentations(...args),
}));

import {
  isTracingEnabled,
  resolveTraceEndpoint,
  resetTracingForTests,
  startTracing,
  stopTracing,
} from "../src/telemetry/otel";

describe("resolveTraceEndpoint", () => {
  afterEach(() => {
    delete process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
    delete process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT;
  });

  it("returns null without any configured endpoint", () => {
    expect(resolveTraceEndpoint()).toBeNull();
  });

  it("appends the /v1/traces suffix to an OTLP base endpoint", () => {
    expect(resolveTraceEndpoint("http://tempo:4318")).toBe("http://tempo:4318/v1/traces");
  });

  it("keeps a fully-qualified traces endpoint untouched", () => {
    expect(resolveTraceEndpoint("http://collector:4318/v1/traces")).toBe(
      "http://collector:4318/v1/traces",
    );
  });

  it("prefers OTEL_EXPORTER_OTLP_TRACES_ENDPOINT over the base endpoint", () => {
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT = "http://tempo:4318";
    process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT = "http://gateway:4318/v1/traces";
    expect(resolveTraceEndpoint()).toBe("http://gateway:4318/v1/traces");
  });

  it("derives the trace URL from OTEL_EXPORTER_OTLP_ENDPOINT", () => {
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT = "http://tempo:4318";
    expect(resolveTraceEndpoint()).toBe("http://tempo:4318/v1/traces");
  });
});

describe("isTracingEnabled", () => {
  afterEach(() => {
    delete process.env.OTEL_TRACING_ENABLED;
    delete process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
  });

  it("is disabled when no endpoint is configured", () => {
    expect(isTracingEnabled()).toBe(false);
  });

  it("is enabled when an endpoint is configured", () => {
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT = "http://tempo:4318";
    expect(isTracingEnabled()).toBe(true);
  });

  it("can be hard-disabled with OTEL_TRACING_ENABLED=false", () => {
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT = "http://tempo:4318";
    process.env.OTEL_TRACING_ENABLED = "false";
    expect(isTracingEnabled()).toBe(false);
  });
});

describe("startTracing", () => {
  beforeEach(() => {
    resetTracingForTests();
    NodeSDK.mockReset();
    OTLPTraceExporter.mockReset();
    getNodeAutoInstrumentations.mockReset();
    NodeSDK.mockImplementation(() => ({
      start: jest.fn(),
      shutdown: jest.fn().mockResolvedValue(undefined),
    }));
    OTLPTraceExporter.mockImplementation((config: unknown) => ({ config }));
    getNodeAutoInstrumentations.mockReturnValue([{ name: "http" }]);
  });

  afterEach(async () => {
    await stopTracing();
    resetTracingForTests();
  });

  it("does not construct an SDK when tracing is disabled", () => {
    expect(startTracing()).toBeNull();
    expect(NodeSDK).not.toHaveBeenCalled();
    expect(OTLPTraceExporter).not.toHaveBeenCalled();
  });

  it("constructs NodeSDK with the OTLP exporter, instrumentations and service name", () => {
    const sdk = startTracing({
      endpoint: "http://tempo:4318",
      serviceName: "ai-net-backend",
    });

    expect(sdk).not.toBeNull();
    expect(OTLPTraceExporter).toHaveBeenCalledWith({
      url: "http://tempo:4318/v1/traces",
    });

    const sdkConfig = NodeSDK.mock.calls[0][0] as Record<string, unknown>;
    expect(sdkConfig.serviceName).toBe("ai-net-backend");
    expect(Array.isArray(sdkConfig.instrumentations)).toBe(true);
    expect(sdkConfig.traceExporter).toEqual({ config: { url: "http://tempo:4318/v1/traces" } });
  });

  it("falls back to OTEL_SERVICE_NAME and starts the SDK exactly once", () => {
    process.env.OTEL_SERVICE_NAME = "ai-net-backend-staging";
    try {
      const first = startTracing({ endpoint: "http://tempo:4318" });
      const second = startTracing({ endpoint: "http://tempo:4318" });

      expect(second).toBe(first);
      expect(NodeSDK).toHaveBeenCalledTimes(1);

      const sdkConfig = NodeSDK.mock.calls[0][0] as Record<string, unknown>;
      expect(sdkConfig.serviceName).toBe("ai-net-backend-staging");
    } finally {
      delete process.env.OTEL_SERVICE_NAME;
    }
  });
});

describe("stopTracing", () => {
  beforeEach(() => {
    resetTracingForTests();
    NodeSDK.mockReset();
    NodeSDK.mockImplementation(() => ({
      start: jest.fn(),
      shutdown: jest.fn().mockResolvedValue(undefined),
    }));
  });

  afterEach(() => {
    resetTracingForTests();
  });

  it("resolves without an active SDK", async () => {
    await expect(stopTracing()).resolves.toBeUndefined();
  });

  it("shuts the active SDK down and forgets it", async () => {
    startTracing({ endpoint: "http://tempo:4318" });
    await stopTracing();
    await expect(stopTracing()).resolves.toBeUndefined();
  });
});

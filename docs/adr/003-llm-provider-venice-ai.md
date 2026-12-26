# ADR-003: LLM Provider — Venice AI

**Status**: Accepted  
**Date**: 2025-01-01

## Context

Every agent in ai-net (Research, Risk, Coding, Design, Report) delegates its reasoning to an LLM. The coordination layer needs an inference provider that satisfies:

- **Privacy** — agent prompts may contain sensitive business logic or user data; the provider must not use requests to train models.
- **Programmable access** — a stable REST API, per-agent model selection, and streaming support.
- **Cost** — inference is called for every sub-task in a DAG; per-token cost is a direct operating expense.
- **Reliability** — the system must handle provider downtime gracefully without losing tasks.

Alternatives considered:

| Option | Notes |
|---|---|
| **Venice AI** | Privacy-preserving by design (no training on user data), REST API compatible with the OpenAI messages schema, supports multiple model variants. |
| **OpenAI** | Strong models and wide support; uses customer data for training by default (requires opt-out), higher cost at scale. |
| **Anthropic Claude** | Strong reasoning; similar privacy concerns to OpenAI; separate API schema. |
| **Self-hosted (Ollama / vLLM)** | Maximum privacy; significant infrastructure burden; latency and quality depend on hardware available. |
| **Groq** | Very fast; not privacy-focused; model selection is narrower. |

## Decision

Use **Venice AI** as the primary LLM inference provider. The integration lives in `backend/src/services/venice/`.

Key design choices within the integration:

**Model routing**: Each agent type maps to a specific Venice model (`MODEL_MAP` in `client.ts`): general agents (`research`, `risk`, `design`, `report`) use `venice-xl`; the `coding` agent uses `venice-code`.

**Circuit breaker**: A `CircuitBreaker` instance wraps all outbound Venice calls. After a configurable number of consecutive failures the breaker opens, and subsequent calls fast-fail rather than queuing behind a hung upstream. This protects the agent queue from cascading delays.

**Response caching**: `VeniceResponseCache` caches completed responses keyed by prompt + agent type + model version. Coding responses have a shorter TTL (1 hour default) because they are more context-sensitive; general responses cache for 24 hours. Stale cache entries are served as a fallback when the circuit is open or all providers fail.

**Provider fallback chain**: The client accepts a list of provider configs (`VENICE_FALLBACK_API_KEYS`). On a retriable error (429, 503, 500, 502, 504) the client retries the same provider with exponential backoff and ±20% jitter; on a non-retriable error (401, persistent failure) it fails over to the next provider.

**Token budget**: A hard cap of 8,192 tokens per request is enforced before hitting the network. Requests above this limit raise `TokenBudgetExceededError` immediately.

**Request deduplication**: Concurrent identical requests (same cache key) are coalesced into a single upstream call by `RequestDeduplicator`.

**Rate limiting**: The coordinator enforces prompt character boundaries before invoking Venice, as defined in AGENTS.md.

## Consequences

**Positive**

- Privacy-preserving inference means prompts containing user task descriptions and intermediate agent results are not used to train third-party models.
- The circuit breaker and stale-cache fallback keep the system partially functional during Venice outages; agents degrade gracefully rather than failing hard.
- The provider fallback chain allows multiple API keys or endpoints to be configured, increasing resilience against rate limits.
- The OpenAI-compatible messages schema means the integration code is straightforward to redirect to a different provider if needed.

**Negative / obligations**

- Venice AI's model quality and latency characteristics differ from OpenAI; benchmarking agent output quality against GPT-4 or Claude is recommended before production use.
- The in-process response cache is not shared across backend instances; a horizontally scaled deployment will lose cache locality unless a shared cache (Redis) is wired in.
- Stale cache fallback means agents may return outdated answers during extended outages; callers must decide whether staleness is acceptable for a given task type.
- The `VENICE_API_KEY` and any `VENICE_FALLBACK_API_KEYS` are secrets; they must never appear in source files and must be injected via environment variables or a secrets manager.

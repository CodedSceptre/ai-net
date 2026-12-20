# WebSocket API

Real-time task execution updates are streamed over a WebSocket endpoint. This document covers connection setup, the authentication handshake, heartbeat protocol, the full event catalogue with JSON schemas, error close codes, reconnection strategy, and runnable client examples in TypeScript and Python.

---

## 1. Endpoint

```
ws://<host>/tasks/:taskId/stream
wss://<host>/tasks/:taskId/stream   (TLS in production)
```

| Environment        | Base URL                                         |
|--------------------|--------------------------------------------------|
| Local development  | `ws://localhost:3000/tasks/:taskId/stream`       |
| Stellar Testnet    | `wss://api.testnet.ai-net.epta-node.io/tasks/:taskId/stream` |

### Query parameters

| Parameter     | Type    | Required | Description |
|---------------|---------|----------|-------------|
| `lastEventId` | integer ≥ 0 | No | Resume cursor. The server replays all events with `seq > lastEventId` and then streams live events. Omit to receive the full history from `seq 0`. |
| `traceId`     | string  | No | Trace correlation ID. If omitted the server generates one and includes it in every event it sends. |

**Example with cursor:**
```
ws://localhost:3000/tasks/task_abc123/stream?lastEventId=4&traceId=my-trace-001
```

---

## 2. Connection Lifecycle

```
Client                                     Server
  │                                           │
  │── TCP + WS Upgrade ─────────────────────▶│
  │◀─ 101 Switching Protocols ───────────────│
  │                                           │  (auth timer starts — 10 s)
  │── { walletPublicKey: "G..." } ──────────▶│
  │                                           │  (verify ownership)
  │◀─ event replay (seq 0 … N) ──────────────│
  │◀─ live events ────────────────────────────│
  │                                           │  (heartbeat every 30 s)
  │◀─ { type: "ping" } ──────────────────────│
  │── { type: "pong" } ─────────────────────▶│
  │◀─ { type: "ping" } ──────────────────────│  (pong not received within 10 s)
  │                                           │── close(4408, "Heartbeat timeout")
  │                                           │
  │◀─ { type: "task_completed", … } ─────────│  (stream ends naturally)
  │                                           │── server closes the socket
```

### 2.1 Open

Establish a standard WebSocket handshake by sending an HTTP Upgrade request to the endpoint. No special HTTP headers are required beyond those in the standard handshake.

### 2.2 Authentication handshake

The **first message** you send after the connection is opened must be a JSON object containing the wallet public key that owns the task:

```json
{ "walletPublicKey": "GBZXN7AAAA..." }
```

The server validates that the supplied key matches the task owner recorded at task creation time. The connection is closed immediately if:

- the first message is not valid JSON → close code `4400`
- `walletPublicKey` is absent or not a string → close code `4400`
- the key does not match the task owner → close code `4403`
- the task does not exist → close code `4404`
- no message is received within 10 seconds → close code `4401`

On successful authentication the server begins the event replay (see §3).

### 2.3 Event replay

After authentication the server immediately streams all events that have already been recorded for the task, ordered by their `seq` cursor. If `?lastEventId=N` was supplied, only events with `seq > N` are replayed; otherwise the replay starts at `seq 0`.

Replay completes before any new live event is delivered, and the server subscribes to live events before starting the replay so no event is lost during the transition.

### 2.4 Heartbeat

After authentication the server sends a `ping` message every **30 seconds**:

```json
{ "type": "ping" }
```

The client must reply with a `pong` within **10 seconds**:

```json
{ "type": "pong" }
```

If the pong does not arrive in time the server closes the socket with code `4408` ("Heartbeat timeout"). Any other message received resets the inactivity timer.

### 2.5 Inactivity timeout

Connections that authenticate but then go silent for **30 minutes** are closed with code `4408` ("Inactivity timeout").

### 2.6 Close

The server closes the connection after the final task lifecycle event (`task_completed` or `task_failed`) has been delivered. Clients may also close at any time with a standard WebSocket close frame (code `1000`).

---

## 3. Event Envelope

Every server-sent message is a JSON object. The fields common to all events:

```jsonc
{
  "type": "node_started",          // snake_case event type (see §4)
  "taskId": "task_abc123",         // task this event belongs to
  "seq": 2,                        // per-task monotonic cursor (starts at 0)
  "timestamp": "2026-08-31T12:00:01.000Z",  // ISO-8601 wall-clock time
  "version": 2,                    // schema version (integer)
  "traceId": "abc-def-123",        // trace correlation ID
  // ... type-specific fields (see §4)
}
```

| Field       | Type   | Description |
|-------------|--------|-------------|
| `type`      | string | Event type discriminator in `snake_case` |
| `taskId`    | string | The task this event belongs to |
| `seq`       | integer | Per-task monotonic sequence number starting at 0. Use this as your `lastEventId` resume cursor |
| `timestamp` | string | ISO-8601 wall-clock time the event occurred |
| `version`   | integer | Schema version. Current: `2`. See [docs/EVENTS.md](./EVENTS.md) for version history |
| `traceId`   | string | Trace correlation ID for distributed tracing |

---

## 4. Event Catalogue

### 4.1 `node_started`

A DAG node began execution.

```json
{
  "type": "node_started",
  "taskId": "task_abc123",
  "nodeId": "node_research_1",
  "seq": 1,
  "timestamp": "2026-08-31T12:00:01.000Z",
  "version": 2,
  "traceId": "abc-def-123",
  "payload": {
    "agentType": "research",
    "timeoutMs": 30000
  }
}
```

| Payload field | Type    | Required | Description |
|---------------|---------|----------|-------------|
| `agentType`   | string  | Yes      | The type of agent assigned to this node |
| `timeoutMs`   | integer | No (v2+) | Maximum execution time for this node in ms |

---

### 4.2 `node_completed`

A DAG node finished successfully.

```json
{
  "type": "node_completed",
  "taskId": "task_abc123",
  "nodeId": "node_research_1",
  "seq": 2,
  "timestamp": "2026-08-31T12:00:15.000Z",
  "version": 2,
  "traceId": "abc-def-123",
  "payload": {
    "result": { "summary": "Liquidity increased by 14%", "sources": 5 },
    "durationMs": 14000
  }
}
```

| Payload field | Type    | Required | Description |
|---------------|---------|----------|-------------|
| `result`      | any     | Yes      | The agent's output for this node |
| `durationMs`  | integer | No (v2+) | Agent response time in ms |

---

### 4.3 `node_failed`

A DAG node failed after exhausting retries.

```json
{
  "type": "node_failed",
  "taskId": "task_abc123",
  "nodeId": "node_risk_1",
  "seq": 3,
  "timestamp": "2026-08-31T12:01:00.000Z",
  "version": 2,
  "traceId": "abc-def-123",
  "payload": {
    "error": "Agent timeout after 30s",
    "retryCount": 3
  }
}
```

| Payload field | Type    | Required | Description |
|---------------|---------|----------|-------------|
| `error`       | string  | Yes      | Human-readable failure reason |
| `retryCount`  | integer | No (v2+) | Number of retry attempts before giving up |

**Recovery action:** `node_failed` does not necessarily mean the task will fail. Other DAG nodes may still succeed. Wait for `task_completed` or `task_failed` to know the final outcome.

---

### 4.4 `payment_locked`

XLM has been locked in a Stellar escrow claimable balance for this node's agent.

```json
{
  "type": "payment_locked",
  "taskId": "task_abc123",
  "nodeId": "node_research_1",
  "seq": 4,
  "timestamp": "2026-08-31T12:00:02.000Z",
  "version": 2,
  "traceId": "abc-def-123",
  "payload": {
    "balanceId": "000000aabbcc...",
    "amountStroops": 50000000,
    "xlmAmount": 5.0
  }
}
```

| Payload field   | Type    | Required | Description |
|-----------------|---------|----------|-------------|
| `balanceId`     | string  | Yes      | Stellar claimable balance ID |
| `amountStroops` | integer | Yes      | Amount locked, in stroops (1 XLM = 10 000 000 stroops) |
| `xlmAmount`     | number  | No (v2+) | XLM equivalent of the locked amount |

---

### 4.5 `payment_released`

Escrowed funds have been released to the agent on the Stellar network.

```json
{
  "type": "payment_released",
  "taskId": "task_abc123",
  "nodeId": "node_research_1",
  "seq": 5,
  "timestamp": "2026-08-31T12:00:16.000Z",
  "version": 2,
  "traceId": "abc-def-123",
  "payload": {
    "txHash": "d8e3b4a2c1f9e8d7...",
    "ledgerSequence": 5241098
  }
}
```

| Payload field     | Type    | Required | Description |
|-------------------|---------|----------|-------------|
| `txHash`          | string  | Yes      | Stellar transaction hash of the release |
| `ledgerSequence`  | integer | No (v2+) | Stellar ledger sequence at which the release was confirmed |

---

### 4.6 `task_completed`

All DAG nodes completed successfully. The task is done.

```json
{
  "type": "task_completed",
  "taskId": "task_abc123",
  "seq": 6,
  "timestamp": "2026-08-31T12:01:30.000Z",
  "version": 2,
  "traceId": "abc-def-123",
  "payload": {
    "durationMs": 90000
  }
}
```

| Payload field | Type    | Required | Description |
|---------------|---------|----------|-------------|
| `durationMs`  | integer | No (v2+) | Total task duration from creation to completion in ms |

The server closes the WebSocket connection after sending this event.

---

### 4.7 `task_failed`

The task failed — all retries exhausted or a non-recoverable error occurred.

```json
{
  "type": "task_failed",
  "taskId": "task_abc123",
  "seq": 7,
  "timestamp": "2026-08-31T12:01:30.000Z",
  "version": 2,
  "traceId": "abc-def-123",
  "payload": {
    "error": "All agent dispatches failed",
    "failedStage": "dispatch"
  }
}
```

| Payload field  | Type   | Required | Description |
|----------------|--------|----------|-------------|
| `error`        | string | No       | Human-readable failure reason |
| `failedStage`  | string | No (v2+) | The pipeline stage where the failure occurred (`dispatch`, `execution`, `payment`) |

The server closes the WebSocket connection after sending this event.

---

### 4.8 `ping` (server → client)

A heartbeat probe. See §2.4.

```json
{ "type": "ping" }
```

---

## 5. Close Codes

Application-defined close codes use the RFC 6455 reserved range `4000–4999`.

| Code   | Name              | Meaning | Recovery action |
|--------|-------------------|---------|-----------------|
| `4400` | Bad Request       | First message was not a valid auth object, or was not valid JSON | Fix the auth message format and reconnect |
| `4401` | Auth Timeout      | No auth message arrived within the 10-second deadline | Reconnect and send the auth message immediately after open |
| `4403` | Forbidden         | `walletPublicKey` does not match the task owner | Verify you are using the correct key for this task |
| `4404` | Task Not Found    | The `:taskId` in the URL does not exist | Verify the task ID; it may have been deleted |
| `4408` | Stale / Timeout   | Heartbeat pong was not received in time, or connection was inactive for 30 minutes | Reconnect with the last `seq` as `lastEventId` to resume |

Standard WebSocket codes (`1000` Normal Closure, `1001` Going Away, `1006` Abnormal Closure) also apply and should be handled normally.

---

## 6. Reconnection Strategy

The server delivers events with a monotonic `seq` cursor. Persist the last `seq` you received and pass it as `?lastEventId=<seq>` on reconnect. The server will replay any events you missed and then resume live streaming.

**Recommended strategy: exponential back-off with jitter**

| Attempt | Base delay | With jitter (±20%) |
|---------|-----------|---------------------|
| 1       | 1 s       | 0.8–1.2 s           |
| 2       | 2 s       | 1.6–2.4 s           |
| 3       | 4 s       | 3.2–4.8 s           |
| 4       | 8 s       | 6.4–9.6 s           |
| 5+      | 16 s cap  | 12.8–19.2 s         |

Stop retrying after `task_completed` or `task_failed` — the task is done and the stream will not produce further events.

Do not retry on close code `4403` (Forbidden) or `4404` (Task Not Found) — these are permanent errors that retrying will not fix.

---

## 7. Client Examples

### 7.1 TypeScript

```typescript
const TASK_ID = 'task_abc123';
const WALLET_PUBLIC_KEY = 'GBZXN7AAAA...';
const BASE_URL = 'ws://localhost:3000';

interface TaskEvent {
  type: string;
  taskId: string;
  seq: number;
  timestamp: string;
  version: number;
  traceId?: string;
  nodeId?: string;
  payload?: Record<string, unknown>;
}

// Permanent errors — do not retry
const FATAL_CLOSE_CODES = new Set([4403, 4404]);

function connectTaskStream(
  taskId: string,
  walletPublicKey: string,
  onEvent: (event: TaskEvent) => void,
): () => void {
  let lastSeq = -1;
  let retryCount = 0;
  let ws: WebSocket | null = null;
  let stopped = false;

  function connect(): void {
    const url =
      lastSeq >= 0
        ? `${BASE_URL}/tasks/${taskId}/stream?lastEventId=${lastSeq}`
        : `${BASE_URL}/tasks/${taskId}/stream`;

    ws = new WebSocket(url);

    ws.addEventListener('open', () => {
      retryCount = 0;
      ws!.send(JSON.stringify({ walletPublicKey }));
    });

    ws.addEventListener('message', ({ data }) => {
      const event = JSON.parse(data as string) as TaskEvent;

      if (event.type === 'ping') {
        ws!.send(JSON.stringify({ type: 'pong' }));
        return;
      }

      if (event.seq !== undefined) {
        lastSeq = event.seq;
      }

      onEvent(event);

      if (event.type === 'task_completed' || event.type === 'task_failed') {
        stopped = true;
        ws!.close(1000);
      }
    });

    ws.addEventListener('close', ({ code }) => {
      if (stopped || FATAL_CLOSE_CODES.has(code)) return;

      const baseDelay = Math.min(1000 * 2 ** retryCount, 16_000);
      const jitter = baseDelay * 0.2 * (Math.random() * 2 - 1);
      const delay = Math.round(baseDelay + jitter);
      retryCount += 1;

      console.warn(`WebSocket closed (${code}), reconnecting in ${delay}ms…`);
      setTimeout(connect, delay);
    });

    ws.addEventListener('error', (err) => {
      console.error('WebSocket error', err);
    });
  }

  connect();

  // Return a stop function
  return () => {
    stopped = true;
    ws?.close(1000);
  };
}

// Usage
const stop = connectTaskStream(TASK_ID, WALLET_PUBLIC_KEY, (event) => {
  console.log(`[seq=${event.seq}] ${event.type}`, event.payload ?? '');
  if (event.type === 'payment_released') {
    console.log('Payment tx hash:', (event.payload as { txHash: string }).txHash);
  }
});

// Stop streaming early if needed
// stop();
```

---

### 7.2 Python

```python
import json
import time
import random
import threading
import websocket  # pip install websocket-client

TASK_ID = "task_abc123"
WALLET_PUBLIC_KEY = "GBZXN7AAAA..."
BASE_URL = "ws://localhost:3000"

FATAL_CLOSE_CODES = {4403, 4404}


class TaskStreamClient:
    def __init__(self, task_id: str, wallet_public_key: str):
        self.task_id = task_id
        self.wallet_public_key = wallet_public_key
        self.last_seq = -1
        self.retry_count = 0
        self.stopped = False
        self._ws = None

    def _build_url(self) -> str:
        base = f"{BASE_URL}/tasks/{self.task_id}/stream"
        if self.last_seq >= 0:
            return f"{base}?lastEventId={self.last_seq}"
        return base

    def _on_open(self, ws):
        self.retry_count = 0
        auth = json.dumps({"walletPublicKey": self.wallet_public_key})
        ws.send(auth)

    def _on_message(self, ws, raw: str):
        event = json.loads(raw)
        event_type = event.get("type")

        if event_type == "ping":
            ws.send(json.dumps({"type": "pong"}))
            return

        if "seq" in event:
            self.last_seq = event["seq"]

        self.on_event(event)

        if event_type in ("task_completed", "task_failed"):
            self.stopped = True
            ws.close()

    def _on_close(self, ws, code, message):
        if self.stopped or code in FATAL_CLOSE_CODES:
            return

        base_delay = min(1.0 * (2 ** self.retry_count), 16.0)
        jitter = base_delay * 0.2 * (random.random() * 2 - 1)
        delay = base_delay + jitter
        self.retry_count += 1

        print(f"WebSocket closed ({code}), reconnecting in {delay:.1f}s…")
        time.sleep(delay)
        self._connect()

    def _on_error(self, ws, error):
        print(f"WebSocket error: {error}")

    def on_event(self, event: dict):
        """Override this method to handle events."""
        seq = event.get("seq", "?")
        print(f"[seq={seq}] {event['type']}", event.get("payload", ""))

        if event["type"] == "payment_released":
            tx_hash = event.get("payload", {}).get("txHash")
            print(f"Payment tx hash: {tx_hash}")

    def _connect(self):
        self._ws = websocket.WebSocketApp(
            self._build_url(),
            on_open=self._on_open,
            on_message=self._on_message,
            on_close=self._on_close,
            on_error=self._on_error,
        )
        thread = threading.Thread(target=self._ws.run_forever, daemon=True)
        thread.start()

    def start(self):
        self._connect()

    def stop(self):
        self.stopped = True
        if self._ws:
            self._ws.close()


# Usage
client = TaskStreamClient(TASK_ID, WALLET_PUBLIC_KEY)
client.start()

# Keep the main thread alive until the task finishes
while not client.stopped:
    time.sleep(0.5)
```

---

## 8. Rate Limits

| Limit                            | Default | Close code on breach |
|----------------------------------|---------|----------------------|
| Concurrent connections per IP    | 5       | HTTP 429 (upgrade rejected) |
| Messages received per connection per minute | 100 | `4400` |
| Inactivity timeout               | 30 min  | `4408` |

---

## 9. Related Documentation

- [Event Schema Reference](./EVENTS.md) — full payload schemas with version history
- [API Reference](./API_REFERENCE.md) — REST endpoints for creating tasks and querying status
- Backend source: [`backend/src/api/routes/stream.ts`](../backend/src/api/routes/stream.ts)
- Protocol types: [`backend/src/types/stream.ts`](../backend/src/types/stream.ts)

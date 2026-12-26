/**
 * Unit tests for the abandoned-task cleanup service (issue #1047).
 *
 * Coverage:
 *  - the scheduler ticks on the configured interval and stops cleanly
 *  - tasks stuck in `running` past the threshold fail with reason `timeout`
 *  - unfinished DAG nodes are failed with the timeout reason
 *  - a `task_timed_out` event row is persisted in the task event history
 *  - `task_timed_out` (then terminal `task_failed`) is emitted on the bus
 *  - escrow is released back to the submitter for every cleaned-up task
 *  - the timed-out task's queued/active job is cancelled
 *  - the sweep logs the number of cleaned-up tasks and is idempotent
 *
 * The scheduler is exercised with Jest fake timers; the task store runs on a
 * real in-memory SQLite database so the cleanup SQL actually executes.
 */

// Silence logger output during tests.
jest.mock('../utils/logger', () => {
  const stub: Record<string, unknown> = {
    trace: () => {},
    debug: () => {},
    info: () => {},
    warn: () => {},
    error: () => {},
    fatal: () => {},
  };
  stub['child'] = () => stub;
  return { createLogger: () => stub };
});

// Real SQLite so the stuck-task queries execute instead of hitting the
// statement-level manual mock installed for suites that don't touch SQL.
jest.mock('better-sqlite3', () => jest.requireActual('better-sqlite3'));

import Database from 'better-sqlite3';
import { createTaskDb, type TaskDb, type TimedOutTask } from '../db/tasks';
import type { Task, DAGNode } from '../types/task';
import {
  TaskCleanupService,
  TASK_TIMEOUT_REASON,
  type EscrowReleaser,
  type EventBusLike,
  type JobQueueLike,
} from './taskCleanup';

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

/** Fixed clock so cutoff arithmetic is deterministic. */
const FIXED_NOW = new Date('2027-03-04T12:00:00.000Z');

const THIRTY_MINUTES_MS = 30 * 60 * 1000;
const TEN_MINUTES_MS = 10 * 60 * 1000;

function makeDag(): DAGNode[] {
  return [
    { nodeId: 'node-1', type: 'research', dependencies: [], status: 'completed' },
    { nodeId: 'node-2', type: 'coding', dependencies: ['node-1'], status: 'running' },
    { nodeId: 'node-3', type: 'review', dependencies: ['node-2'], status: 'pending' },
  ];
}

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task_stuck',
    prompt: 'Summarise the repository',
    walletPublicKey: 'GWALLET',
    status: 'running',
    dag: makeDag(),
    createdAt: FIXED_NOW.toISOString(),
    updatedAt: FIXED_NOW.toISOString(),
    ...overrides,
  };
}

function makeTaskDb(): TaskDb {
  const raw = new Database(':memory:');
  raw.exec(`
    CREATE TABLE IF NOT EXISTS tasks (
      id              TEXT PRIMARY KEY,
      prompt          TEXT NOT NULL,
      walletPublicKey TEXT NOT NULL DEFAULT '',
      status          TEXT NOT NULL DEFAULT 'queued',
      dagJson         TEXT NOT NULL DEFAULT '[]',
      createdAt       TEXT NOT NULL,
      updatedAt       TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS task_events (
      id        INTEGER PRIMARY KEY AUTOINCREMENT,
      taskId    TEXT    NOT NULL,
      type      TEXT    NOT NULL,
      nodeId    TEXT,
      payload   TEXT,
      timestamp TEXT    NOT NULL
    );
  `);
  return createTaskDb(raw);
}

interface RecordingBus {
  bus: EventBusLike;
  emitted: Array<{ taskId: string; event: Record<string, any> }>;
}

function makeBus(): RecordingBus {
  const emitted: RecordingBus['emitted'] = [];
  return {
    emitted,
    bus: {
      emit: (taskId: string, event: any) => {
        emitted.push({ taskId, event: { ...event } });
        return true;
      },
    },
  };
}

function makeReleaser(
  hashes: string[] = ['tx_timeout_1'],
): { releaser: EscrowReleaser; calls: Array<{ taskId: string; wallet: string }> } {
  const calls: Array<{ taskId: string; wallet: string }> = [];
  return {
    calls,
    releaser: async (taskId, submitterWallet) => {
      calls.push({ taskId, wallet: submitterWallet });
      return hashes;
    },
  };
}

function makeJobQueue(): { queue: JobQueueLike; updateStatus: jest.Mock } {
  const updateStatus = jest.fn();
  return {
    updateStatus,
    queue: {
      getJobByTaskId: (taskId: string) => (taskId === 'task_stuck' ? { id: 'job_1' } : undefined),
      getStore: () => ({ updateStatus }),
    },
  };
}

interface ServiceFixture {
  service: TaskCleanupService;
  db: TaskDb;
  bus: RecordingBus;
  releaser: { releaser: EscrowReleaser; calls: Array<{ taskId: string; wallet: string }> };
  jobQueue: { queue: JobQueueLike; updateStatus: jest.Mock };
  logger: { info: jest.Mock; warn: jest.Mock; error: jest.Mock };
}

function makeService(
  overrides: { stuckThresholdMs?: number; releaseHashes?: string[]; releaseError?: boolean } = {},
): ServiceFixture {
  const db = makeTaskDb();
  const bus = makeBus();
  const releaser = makeReleaser(overrides.releaseHashes);
  const jobQueue = makeJobQueue();
  const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };

  const releaseEscrow: EscrowReleaser = overrides.releaseError
    ? async () => {
        throw new Error('Horizon unavailable');
      }
    : releaser.releaser;

  const service = new TaskCleanupService({
    stuckThresholdMs: overrides.stuckThresholdMs ?? THIRTY_MINUTES_MS,
    deps: {
      taskDb: db,
      eventBus: bus.bus,
      releaseEscrow,
      jobQueue: jobQueue.queue,
      now: () => FIXED_NOW,
      logger,
    },
  });

  return { service, db, bus, releaser, jobQueue, logger };
}

/** Insert a task whose last update is `minutesAgo` before the fixed clock. */
function insertTask(
  db: TaskDb,
  overrides: Partial<Task> & { minutesAgo?: number },
): void {
  const { minutesAgo = 45, ...taskOverrides } = overrides;
  const stamp = new Date(FIXED_NOW.getTime() - minutesAgo * 60_000).toISOString();
  db.insert(
    makeTask({
      ...taskOverrides,
      createdAt: stamp,
      updatedAt: stamp,
    }),
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Scheduler
// ─────────────────────────────────────────────────────────────────────────────

describe('TaskCleanupService — scheduler', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('runs a sweep on the configured interval', async () => {
    const { service } = makeService();
    const runSpy = jest.spyOn(service, 'runNow').mockResolvedValue({
      cleanedUp: 0,
      taskIds: [],
      escrowTxHashes: [],
    });

    service.start();
    expect(service.isStarted()).toBe(true);

    jest.advanceTimersByTime(TEN_MINUTES_MS);
    await Promise.resolve();
    expect(runSpy).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(TEN_MINUTES_MS);
    await Promise.resolve();
    expect(runSpy).toHaveBeenCalledTimes(2);

    service.stop();
    expect(service.isStarted()).toBe(false);
  });

  it('does not create a second interval when started twice', () => {
    const { service } = makeService();
    const runSpy = jest.spyOn(service, 'runNow').mockResolvedValue({
      cleanedUp: 0,
      taskIds: [],
      escrowTxHashes: [],
    });
    const setIntervalSpy = jest.spyOn(global, 'setInterval');

    service.start();
    service.start();

    expect(setIntervalSpy).toHaveBeenCalledTimes(1);

    service.stop();
    setIntervalSpy.mockRestore();
    runSpy.mockRestore();
  });

  it('stop() clears the interval so no further sweeps run', async () => {
    const { service } = makeService();
    const runSpy = jest.spyOn(service, 'runNow').mockResolvedValue({
      cleanedUp: 0,
      taskIds: [],
      escrowTxHashes: [],
    });

    service.start();
    service.stop();

    jest.advanceTimersByTime(TEN_MINUTES_MS * 5);
    await Promise.resolve();

    // Only the immediate startup sweep ran — no interval-driven ones.
    expect(runSpy).toHaveBeenCalledTimes(1);
    runSpy.mockRestore();
  });

  it('stop() without start() does not throw', () => {
    const { service } = makeService();
    expect(() => service.stop()).not.toThrow();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Stuck-task detection and timeout transition
// ─────────────────────────────────────────────────────────────────────────────

describe('TaskCleanupService — stuck-task cleanup', () => {
  it('fails tasks running longer than the threshold with reason timeout', async () => {
    const { service, db } = makeService();
    insertTask(db, { id: 'task_stuck', minutesAgo: 45 });
    insertTask(db, { id: 'task_fresh', minutesAgo: 5 });
    insertTask(db, {
      id: 'task_done',
      status: 'completed',
      minutesAgo: 90,
    });

    const result = await service.runNow();

    expect(result.cleanedUp).toBe(1);
    expect(result.taskIds).toEqual(['task_stuck']);

    expect(db.findById('task_stuck')?.status).toBe('failed');
    expect(db.findById('task_fresh')?.status).toBe('running');
    expect(db.findById('task_done')?.status).toBe('completed');
  });

  it('marks unfinished DAG nodes failed with the timeout reason', async () => {
    const { service, db } = makeService();
    insertTask(db, { id: 'task_stuck', minutesAgo: 35 });

    await service.runNow();

    const dag = db.findById('task_stuck')?.dag ?? [];
    const byNode = new Map(dag.map((node) => [node.nodeId, node]));
    expect(byNode.get('node-1')?.status).toBe('completed');
    expect(byNode.get('node-2')?.status).toBe('failed');
    expect(byNode.get('node-2')?.error).toBe(TASK_TIMEOUT_REASON);
    expect(byNode.get('node-3')?.status).toBe('failed');
    expect(byNode.get('node-3')?.error).toBe(TASK_TIMEOUT_REASON);
  });

  it('records a task_timed_out event row in the task event history', async () => {
    const { service, db } = makeService();
    insertTask(db, { id: 'task_stuck', minutesAgo: 40 });

    await service.runNow();

    const history = db.getEventHistory('task_stuck');
    const timedOut = history.find((event) => event.type === 'task_timed_out');
    expect(timedOut).toBeDefined();
    expect(timedOut?.payload).toMatchObject({ reason: TASK_TIMEOUT_REASON });
    expect((timedOut?.payload as { stuckMs?: number }).stuckMs).toBeGreaterThanOrEqual(
      THIRTY_MINUTES_MS,
    );
  });

  it('emits task_timed_out followed by the terminal task_failed event', async () => {
    const { service, db, bus } = makeService();
    insertTask(db, { id: 'task_stuck', minutesAgo: 40 });

    await service.runNow();

    const types = bus.emitted.map((entry) => entry.event.type);
    expect(types).toEqual(['task_timed_out', 'task_failed']);

    const timedOut = bus.emitted[0]!;
    expect(timedOut.taskId).toBe('task_stuck');
    expect(timedOut.event.taskId).toBe('task_stuck');
    expect(timedOut.event.payload).toMatchObject({
      reason: TASK_TIMEOUT_REASON,
      refundTxHashes: ['tx_timeout_1'],
    });

    const failed = bus.emitted[1]!;
    expect(failed.taskId).toBe('task_stuck');
    expect(failed.event.payload).toMatchObject({ error: TASK_TIMEOUT_REASON });
  });

  it('releases escrow back to the submitter wallet and reports the tx hashes', async () => {
    const { service, db, releaser } = makeService({ releaseHashes: ['tx_a', 'tx_b'] });
    insertTask(db, { id: 'task_stuck', walletPublicKey: 'GSUBMITTER', minutesAgo: 50 });

    const result = await service.runNow();

    expect(releaser.calls).toEqual([{ taskId: 'task_stuck', wallet: 'GSUBMITTER' }]);
    expect(result.escrowTxHashes).toEqual(['tx_a', 'tx_b']);
  });

  it('keeps the failed transition and event emission when escrow release fails', async () => {
    const { service, db, bus, logger } = makeService({ releaseError: true });
    insertTask(db, { id: 'task_stuck', minutesAgo: 40 });

    const result = await service.runNow();

    expect(db.findById('task_stuck')?.status).toBe('failed');
    expect(result.cleanedUp).toBe(1);
    expect(result.escrowTxHashes).toEqual([]);
    expect(bus.emitted.map((e) => e.event.type)).toEqual(['task_timed_out', 'task_failed']);
    expect(logger.error).toHaveBeenCalled();
  });

  it('cancels the queued/active job of every timed-out task', async () => {
    const { service, db, jobQueue } = makeService();
    insertTask(db, { id: 'task_stuck', minutesAgo: 40 });

    await service.runNow();

    expect(jobQueue.updateStatus).toHaveBeenCalledWith(
      'job_1',
      'failed',
      expect.objectContaining({ lastError: expect.stringContaining('timed out') }),
    );
  });

  it('logs the sweep result including the cleaned-up count', async () => {
    const { service, db, logger } = makeService();
    insertTask(db, { id: 'task_stuck', minutesAgo: 40 });

    await service.runNow();

    const call = logger.info.mock.calls.find(([, message]) => message === 'task cleanup sweep completed');
    expect(call).toBeDefined();
    expect(call?.[0]).toMatchObject({ cleanedUp: 1, taskIds: ['task_stuck'] });
  });

  it('is idempotent — a second sweep finds nothing left to clean up', async () => {
    const { service, db, releaser } = makeService();
    insertTask(db, { id: 'task_stuck', minutesAgo: 40 });

    const first = await service.runNow();
    const second = await service.runNow();

    expect(first.cleanedUp).toBe(1);
    expect(second.cleanedUp).toBe(0);
    expect(second.taskIds).toEqual([]);
    // Escrow release runs once per cleaned-up task, never twice.
    expect(releaser.calls).toHaveLength(1);
  });

  it('continues cleaning up remaining tasks when one escrow release throws', async () => {
    const { service, db, releaser, bus } = makeService();
    let firstCall = true;
    const failingThenWorking: EscrowReleaser = async (taskId, wallet) => {
      if (firstCall) {
        firstCall = false;
        throw new Error('Horizon 504');
      }
      return releaser.releaser(taskId, wallet);
    };

    // Rebuild the service with the mixed-failure releaser.
    const fixture: ServiceFixture = {
      service: new TaskCleanupService({
        stuckThresholdMs: THIRTY_MINUTES_MS,
        deps: {
          taskDb: db,
          eventBus: bus.bus,
          releaseEscrow: failingThenWorking,
          jobQueue: undefined,
          now: () => FIXED_NOW,
          logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
        },
      }),
      db,
      bus,
      releaser,
      jobQueue: makeJobQueue(),
      logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
    };

    insertTask(db, { id: 'task_a', minutesAgo: 40 });
    insertTask(db, { id: 'task_b', walletPublicKey: 'GWALLET_B', minutesAgo: 41 });

    const result = await fixture.service.runNow();

    expect(result.cleanedUp).toBe(2);
    expect(result.taskIds).toEqual(['task_a', 'task_b']);
    expect(db.findById('task_a')?.status).toBe('failed');
    expect(db.findById('task_b')?.status).toBe('failed');
  });

  it('defaults to the documented 10-minute interval and 30-minute threshold', () => {
    const originalInterval = process.env.TASK_CLEANUP_INTERVAL_MS;
    const originalThreshold = process.env.TASK_STUCK_THRESHOLD_MS;
    delete process.env.TASK_CLEANUP_INTERVAL_MS;
    delete process.env.TASK_STUCK_THRESHOLD_MS;

    const service = new TaskCleanupService({
      deps: { eventBus: makeBus().bus, logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } },
    });

    expect((service as unknown as { intervalMs: number }).intervalMs).toBe(TEN_MINUTES_MS);
    expect((service as unknown as { stuckThresholdMs: number }).stuckThresholdMs).toBe(
      THIRTY_MINUTES_MS,
    );

    if (originalInterval !== undefined) process.env.TASK_CLEANUP_INTERVAL_MS = originalInterval;
    if (originalThreshold !== undefined) process.env.TASK_STUCK_THRESHOLD_MS = originalThreshold;
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Direct task-db coverage for the new store methods
// ─────────────────────────────────────────────────────────────────────────────

describe('TaskDb — stuck-task queries', () => {
  it('listStuckRunning returns only overdue running tasks', () => {
    const db = makeTaskDb();
    insertTask(db, { id: 'task_stuck', minutesAgo: 45 });
    insertTask(db, { id: 'task_fresh', minutesAgo: 5 });
    insertTask(db, { id: 'task_done', status: 'completed', minutesAgo: 60 });

    const cutoff = new Date(FIXED_NOW.getTime() - THIRTY_MINUTES_MS).toISOString();
    const stuck = db.listStuckRunning(cutoff);

    expect(stuck.map((task) => task.id)).toEqual(['task_stuck']);
  });

  it('failStuckRunningTasks reports wallet and stuck duration for each task', () => {
    const db = makeTaskDb();
    insertTask(db, { id: 'task_stuck', walletPublicKey: 'GSUBMITTER', minutesAgo: 40 });

    const cutoff = new Date(FIXED_NOW.getTime() - THIRTY_MINUTES_MS).toISOString();
    const cleaned = db.failStuckRunningTasks(cutoff, TASK_TIMEOUT_REASON, FIXED_NOW.toISOString());

    expect(cleaned).toHaveLength(1);
    const summary: TimedOutTask = cleaned[0]!;
    expect(summary.id).toBe('task_stuck');
    expect(summary.walletPublicKey).toBe('GSUBMITTER');
    expect(summary.stuckMs).toBe(40 * 60_000);
  });

  it('failStuckRunningTasks is a no-op when nothing is overdue', () => {
    const db = makeTaskDb();
    insertTask(db, { id: 'task_fresh', minutesAgo: 1 });

    const cutoff = new Date(FIXED_NOW.getTime() - THIRTY_MINUTES_MS).toISOString();
    expect(db.failStuckRunningTasks(cutoff, TASK_TIMEOUT_REASON, FIXED_NOW.toISOString())).toEqual([]);
    expect(db.findById('task_fresh')?.status).toBe('running');
  });
});

/**
 * TaskCleanupService (issue #1047)
 *
 * Scheduled sweep for abandoned tasks. A task that enters `running` and never
 * completes — because the agent crashed, the coordinator restarted mid-flight,
 * or the executing job was lost — would otherwise stay `running` forever.
 *
 * Every {@link DEFAULT_CLEANUP_INTERVAL_MS 10 minutes} the service:
 *   1. fails every task that has been `running` longer than
 *      {@link DEFAULT_STUCK_THRESHOLD_MS 30 minutes}, recording the `timeout`
 *      reason on the task, its unfinished DAG nodes and its event history;
 *   2. releases the escrowed funds for each timed-out task back to the
 *      submitter wallet;
 *   3. emits a `task_timed_out` event on the EventBus so connected WebSocket
 *      clients observe the transition (followed by the terminal `task_failed`);
 *   4. cancels the task's queued/active job so the worker does not retry it;
 *   5. logs the number of tasks cleaned up.
 *
 * Every collaborator (task DB, job queue, event bus, escrow releaser, clock)
 * is injectable so tests can drive the sweep deterministically without
 * Stellar or timers.
 */

import type { TaskDb, TimedOutTask } from '../db/tasks';
import type { DAGEvent } from '../types/task';
import { createLogger } from '../utils/logger';
import { getConfig } from '../config';

const log = createLogger({ component: 'task-cleanup' });

/** How often the sweep runs. */
export const DEFAULT_CLEANUP_INTERVAL_MS = 10 * 60 * 1000;
/** How long a task may stay `running` before the sweep fails it. */
export const DEFAULT_STUCK_THRESHOLD_MS = 30 * 60 * 1000;
/** Failure reason recorded on tasks and nodes cleaned up by the sweep. */
export const TASK_TIMEOUT_REASON = 'timeout';

/** Releases the escrow held for a task back to its submitter. */
export type EscrowReleaser = (
  taskId: string,
  submitterWallet: string
) => Promise<string[]>;

/** Minimal EventBus surface the cleanup service needs. */
export interface EventBusLike {
  emit(taskId: string, event: DAGEvent): boolean;
}

/** Minimal job-queue surface the cleanup service needs. */
export interface JobQueueLike {
  getJobByTaskId(taskId: string): { id: string } | undefined;
  getStore(): {
    updateStatus(
      id: string,
      status: import('./jobStore').JobStatus,
      updates?: { lastError?: string | null }
    ): void;
  };
}

export interface TaskCleanupResult {
  /** Number of stuck tasks transitioned to failed. */
  cleanedUp: number;
  /** IDs of the tasks that were cleaned up. */
  taskIds: string[];
  /** Stellar transaction hashes of escrow funds returned to submitters. */
  escrowTxHashes: string[];
}

export interface TaskCleanupDeps {
  /** Task store; defaults to the shared production tasks.db writer. */
  taskDb?: TaskDb;
  /** Job queue used to cancel the timed-out task's queued/active job. */
  jobQueue?: JobQueueLike;
  /** Event bus; defaults to the coordinator singleton. */
  eventBus?: EventBusLike;
  /** Escrow release hook; defaults to the Stellar-backed releaser. */
  releaseEscrow?: EscrowReleaser;
  /** Clock provider for deterministic tests. */
  now?: () => Date;
  /** Logger override for tests. */
  logger?: Pick<typeof log, 'info' | 'warn' | 'error'>;
}

export interface TaskCleanupOptions {
  intervalMs?: number;
  stuckThresholdMs?: number;
  deps?: TaskCleanupDeps;
}

export class TaskCleanupService {
  public static readonly INTERVAL_MS = DEFAULT_CLEANUP_INTERVAL_MS;
  public static readonly STUCK_THRESHOLD_MS = DEFAULT_STUCK_THRESHOLD_MS;

  private readonly intervalMs: number;
  private readonly stuckThresholdMs: number;
  private readonly taskDb?: TaskDb;
  private readonly jobQueue?: JobQueueLike;
  private readonly bus: EventBusLike;
  private readonly releaseEscrow: EscrowReleaser;
  private readonly nowFn: () => Date;
  private readonly logger: Pick<typeof log, 'info' | 'warn' | 'error'>;
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(options: TaskCleanupOptions = {}) {
    this.intervalMs =
      options.intervalMs ?? Number(process.env.TASK_CLEANUP_INTERVAL_MS ?? DEFAULT_CLEANUP_INTERVAL_MS);
    this.stuckThresholdMs =
      options.stuckThresholdMs ?? Number(process.env.TASK_STUCK_THRESHOLD_MS ?? DEFAULT_STUCK_THRESHOLD_MS);

    const deps = options.deps ?? {};
    this.taskDb = deps.taskDb;
    this.jobQueue = deps.jobQueue;
    this.bus = deps.eventBus ?? defaultEventBus();
    this.releaseEscrow = deps.releaseEscrow ?? createStellarEscrowReleaser();
    this.nowFn = deps.now ?? (() => new Date());
    this.logger = deps.logger ?? log;
  }

  /** Start the scheduled sweep. Idempotent. */
  start(): void {
    if (this.timer) return;
    void this.runNow().catch((err) => this.logger.error({ err }, 'task cleanup sweep failed'));
    this.timer = setInterval(() => {
      void this.runNow().catch((err) => this.logger.error({ err }, 'task cleanup sweep failed'));
    }, this.intervalMs);
    this.timer.unref?.();
    this.logger.info(
      { intervalMs: this.intervalMs, stuckThresholdMs: this.stuckThresholdMs },
      'task cleanup scheduler started',
    );
  }

  /** Stop the scheduled sweep. Safe to call repeatedly. */
  stop(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
    this.logger.info('task cleanup scheduler stopped');
  }

  /** True while the scheduler is active. */
  isStarted(): boolean {
    return this.timer !== null;
  }

  /** Run one sweep immediately (also what the interval invokes). */
  async runNow(now: Date = this.nowFn()): Promise<TaskCleanupResult> {
    if (this.running) {
      this.logger.warn('task cleanup sweep skipped — previous sweep still running');
      return { cleanedUp: 0, taskIds: [], escrowTxHashes: [] };
    }
    this.running = true;
    try {
      const taskDb = this.taskDb ?? defaultTaskDb();
      const cutoff = new Date(now.getTime() - this.stuckThresholdMs).toISOString();
      const timedOut = taskDb.failStuckRunningTasks(cutoff, TASK_TIMEOUT_REASON, now.toISOString());

      const escrowTxHashes: string[] = [];
      for (const task of timedOut) {
        const refundTxHashes = await this.releaseEscrowFor(task);
        escrowTxHashes.push(...refundTxHashes);
        this.emitTimedOut(task, refundTxHashes);
        this.cancelJob(task.id);
      }

      const result: TaskCleanupResult = {
        cleanedUp: timedOut.length,
        taskIds: timedOut.map((t) => t.id),
        escrowTxHashes,
      };

      this.logger.info(
        {
          cleanedUp: result.cleanedUp,
          taskIds: result.taskIds,
          escrowTxHashes: result.escrowTxHashes.length,
          stuckThresholdMs: this.stuckThresholdMs,
        },
        'task cleanup sweep completed',
      );
      return result;
    } finally {
      this.running = false;
    }
  }

  private async releaseEscrowFor(task: TimedOutTask): Promise<string[]> {
    try {
      return await this.releaseEscrow(task.id, task.walletPublicKey);
    } catch (err) {
      // A failed release must not undo the failed-status transition or block
      // the remaining tasks; reconciliation picks the balance up later.
      this.logger.error({ taskId: task.id, err }, 'escrow release on task timeout failed');
      return [];
    }
  }

  private emitTimedOut(task: TimedOutTask, refundTxHashes: string[]): void {
    const timestamp = new Date(this.nowFn().getTime()).toISOString();
    const payload = {
      reason: TASK_TIMEOUT_REASON,
      stuckMs: task.stuckMs,
      refundTxHashes,
    };

    try {
      this.bus.emit(task.id, {
        type: 'task_timed_out',
        taskId: task.id,
        timestamp,
        payload,
        seq: 0,
      });
      // Terminal lifecycle event so existing clients that only watch
      // task_completed / task_failed also observe the transition.
      this.bus.emit(task.id, {
        type: 'task_failed',
        taskId: task.id,
        timestamp,
        payload: { error: TASK_TIMEOUT_REASON, reason: TASK_TIMEOUT_REASON },
        seq: 0,
      });
    } catch (err) {
      this.logger.warn({ taskId: task.id, err }, 'failed to emit task_timed_out event');
    }
  }

  private cancelJob(taskId: string): void {
    const queue = this.jobQueue ?? defaultJobQueue();
    if (!queue) return;
    try {
      const job = queue.getJobByTaskId(taskId);
      if (!job) return;
      queue.getStore().updateStatus(job.id, 'failed', {
        lastError: 'Task timed out and was cleaned up',
      });
      this.logger.info({ taskId, jobId: job.id }, 'cancelled job for timed-out task');
    } catch (err) {
      this.logger.warn({ taskId, err }, 'could not cancel job for timed-out task');
    }
  }
}

// ---------------------------------------------------------------------------
// Default collaborators — resolved lazily so constructing the service (e.g. in
// tests) never touches the filesystem, Stellar, or the shared singletons.
// ---------------------------------------------------------------------------

function defaultTaskDb(): TaskDb {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { createTaskDb, getTaskDb } = require('../db/tasks') as typeof import('../db/tasks');
  return createTaskDb(getTaskDb());
}

function defaultEventBus(): EventBusLike {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { eventBus } = require('../coordinator/eventBus') as typeof import('../coordinator/eventBus');
  return eventBus;
}

function defaultJobQueue(): JobQueueLike | undefined {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { getGlobalJobQueue } = require('./index') as typeof import('./index');
    return getGlobalJobQueue();
  } catch (err) {
    log.warn({ err }, 'job queue unavailable; timed-out jobs will not be cancelled');
    return undefined;
  }
}

/**
 * Build the production escrow releaser.
 *
 * Prefers the smart-contract `releasePayment` path, which claims the task's
 * claimable balance and pays the recipient — here the submitter wallet — in
 * one transaction. Falls back to refunding every locked payment record through
 * `PaymentService.refund` when the contract module is unavailable. Returns no
 * hashes (and warns once) when no coordinator secret is configured, which is
 * the CI-safe behaviour.
 */
export function createStellarEscrowReleaser(): EscrowReleaser {
  let warnedNoSecret = false;

  return async (taskId: string, submitterWallet: string): Promise<string[]> => {
    const secret = getConfig().STELLAR_COORDINATOR_SECRET;
    if (!secret) {
      if (!warnedNoSecret) {
        log.warn('STELLAR_COORDINATOR_SECRET not set; escrow release on timeout skipped');
        warnedNoSecret = true;
      }
      return [];
    }

    const hashes: string[] = [];

    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { Keypair } = require('@stellar/stellar-sdk') as typeof import('@stellar/stellar-sdk');
      const coordinatorKeypair = Keypair.fromSecret(secret);

      const releaseOnChain = tryLoadStellarRelease();
      if (releaseOnChain) {
        hashes.push(await releaseOnChain(coordinatorKeypair, submitterWallet, taskId));
        log.info({ taskId, submitterWallet }, 'escrow released back to submitter on timeout');
        return hashes;
      }

      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { PaymentService } = require('../payment/payment') as typeof import('../payment/payment');
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { getDb } = require('../db') as typeof import('../db');
      const svc = new PaymentService(getDb() as never);

      const locked = svc
        .listLocalRecords()
        .filter((record) => record.taskId === taskId && record.status === 'locked');

      for (const record of locked) {
        try {
          hashes.push(await svc.refund(taskId, record.nodeId, coordinatorKeypair));
          log.info({ taskId, nodeId: record.nodeId }, 'escrow refunded on task timeout');
        } catch (err) {
          log.error({ taskId, nodeId: record.nodeId, err }, 'escrow refund on timeout failed');
        }
      }
    } catch (err) {
      log.error({ taskId, err }, 'escrow release on task timeout failed');
    }

    return hashes;
  };
}

/** Matches smart-contracts/src/payment/payment.ts releasePayment. */
type StellarReleasePaymentFn = (
  coordinatorKeypair: import('@stellar/stellar-sdk').Keypair,
  recipientPublicKey: string,
  taskId: string
) => Promise<string>;

function tryLoadStellarRelease(): StellarReleasePaymentFn | undefined {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('../../../smart-contracts/src/payment/payment')
      .releasePayment as StellarReleasePaymentFn;
  } catch {
    return undefined;
  }
}

/** Shared singleton, mirroring the other scheduled services. */
let _globalTaskCleanupService: TaskCleanupService | null = null;

export function getGlobalTaskCleanupService(): TaskCleanupService {
  if (!_globalTaskCleanupService) {
    _globalTaskCleanupService = new TaskCleanupService();
  }
  return _globalTaskCleanupService;
}

export function setGlobalTaskCleanupService(service: TaskCleanupService | null): void {
  _globalTaskCleanupService = service;
}

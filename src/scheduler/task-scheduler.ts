import { RetryPolicy } from '../retry/retry-policy.js';
import { defaultDelay } from '../time/delay.js';
import { SchedulerCancelledError, SchedulerRejectedError } from './errors/scheduler.errors.js';
import { createTaskEntry } from './task-entry.js';
import { TaskQueue } from './task-queue.js';
import { TaskRegistry } from './task-registry.js';
import {
  DelayScheduler,
  EnqueueOptions,
  PrimitiveTaskKey,
  SchedulerOptions,
  SchedulerStats,
  TaskEntry,
  TaskFactory,
  TaskKey,
  TypedTaskKey,
} from './types/task-scheduler.types.js';

type SchedulerStatsState = {
  enqueued: number;
  started: number;
  deduplicated: number;
  retried: number;
  failed: number;
  cancelled: number;
  cancelledWaiters: number;
};

export const createTaskKey = <TResult>(value: PrimitiveTaskKey): TypedTaskKey<TResult> =>
  ({ value }) as TypedTaskKey<TResult>;

const getPrimitiveKey = (key: TaskKey): PrimitiveTaskKey =>
  typeof key === 'object' ? key.value : key;

// Author: Artem Skorik

export class TaskScheduler {
  private readonly concurrency: number;
  private readonly retryPolicy: RetryPolicy;
  private readonly delay: DelayScheduler;

  private readonly queue = new TaskQueue();
  private readonly registry = new TaskRegistry();
  private readonly active = new Set<TaskEntry>();
  private readonly statsState: SchedulerStatsState = {
    enqueued: 0,
    started: 0,
    deduplicated: 0,
    retried: 0,
    failed: 0,
    cancelled: 0,
    cancelledWaiters: 0,
  };

  private isShuttingDown = false;
  private shutdownPromise: Promise<void> | undefined;
  private resolveShutdown: (() => void) | undefined;

  public constructor(options: SchedulerOptions) {
    if (!Number.isInteger(options.concurrency) || options.concurrency < 1) {
      throw new RangeError('Scheduler concurrency must be a positive integer');
    }

    this.concurrency = options.concurrency;
    this.retryPolicy = new RetryPolicy(options.retry, options.random ?? Math.random);
    this.delay = options.delay ?? defaultDelay;
  }

  public enqueue<TResult>(
    key: TypedTaskKey<TResult>,
    task: TaskFactory<TResult>,
    options?: EnqueueOptions,
  ): Promise<TResult>;

  public enqueue<TResult>(
    key: PrimitiveTaskKey,
    task: TaskFactory<TResult>,
    options?: EnqueueOptions,
  ): Promise<TResult>;

  public enqueue<TResult>(
    key: TaskKey,
    task: TaskFactory<TResult>,
    options: EnqueueOptions = {},
  ): Promise<TResult> {
    if (this.isShuttingDown) {
      return Promise.reject(new SchedulerRejectedError());
    }

    const primitiveKey = getPrimitiveKey(key);
    const existingEntry = this.registry.get<TResult>(primitiveKey);
    if (existingEntry) {
      this.statsState.deduplicated += 1;
      return this.attachToExistingEntry(existingEntry.promise, options.signal);
    }

    if (options.signal?.aborted) {
      this.statsState.cancelled += 1;
      return Promise.reject(new SchedulerCancelledError('Task was cancelled before enqueue'));
    }

    const entry = createTaskEntry(primitiveKey, task);
    const abortListener = () => {
      if (this.active.has(entry)) {
        entry.controller.abort(options.signal?.reason);
        return;
      }

      this.cancelQueuedEntry(entry, new SchedulerCancelledError('Task was cancelled before execution'));
      this.drain();
    };

    options.signal?.addEventListener('abort', abortListener, { once: true });
    entry.promise.finally(() => options.signal?.removeEventListener('abort', abortListener)).catch(() => undefined);

    this.queue.enqueue(entry);
    this.registry.add(entry);
    this.statsState.enqueued += 1;
    this.drain();

    return entry.promise;
  }

  public getStats(): SchedulerStats {
    return { ...this.statsState };
  }

  public shutdown(): Promise<void> {
    if (this.shutdownPromise) {
      return this.shutdownPromise;
    }

    this.isShuttingDown = true;
    const cancelledError = new SchedulerCancelledError('Task was cancelled due to scheduler shutdown');

    for (const entry of this.queue.drain()) {
      this.cancelQueuedEntry(entry, cancelledError);
    }

    this.shutdownPromise = new Promise<void>((resolve) => {
      this.resolveShutdown = resolve;
      this.resolveShutdownIfIdle();
    });

    return this.shutdownPromise;
  }

  private drain(): void {
    while (!this.isShuttingDown && this.active.size < this.concurrency && this.queue.size > 0) {
      const entry = this.queue.dequeue();
      if (!entry) {
        continue;
      }

      this.active.add(entry);
      this.statsState.started += 1;
      void this.executeEntry(entry);
    }

    this.resolveShutdownIfIdle();
  }

  private async executeEntry<TResult>(entry: TaskEntry<TResult>): Promise<void> {
    try {
      const result = await this.runWithRetries(entry);
      entry.resolve(result);
    } catch (error) {
      if (error instanceof SchedulerCancelledError) {
        this.statsState.cancelled += 1;
      } else {
        this.statsState.failed += 1;
      }

      entry.reject(error);
    } finally {
      this.active.delete(entry);
      this.registry.delete(entry.key);
      this.drain();
    }
  }

  private async runWithRetries<TResult>(entry: TaskEntry<TResult>): Promise<TResult> {
    let lastError: unknown;

    for (let attempt = 1; attempt <= this.retryPolicy.maxAttempts; attempt += 1) {
      if (entry.controller.signal.aborted) {
        throw new SchedulerCancelledError('Task was cancelled during execution');
      }

      try {
        const result = await entry.task({
          attempt,
          signal: entry.controller.signal,
        });

        if (entry.controller.signal.aborted) {
          throw new SchedulerCancelledError('Task was cancelled during execution');
        }

        return result;
      } catch (error) {
        lastError = error;

        if (entry.controller.signal.aborted) {
          throw new SchedulerCancelledError('Task was cancelled during execution');
        }

        if (attempt >= this.retryPolicy.maxAttempts) {
          throw error;
        }

        this.statsState.retried += 1;
        await this.delay(this.retryPolicy.getDelayMs(attempt), entry.controller.signal);
      }
    }

    throw lastError;
  }

  private cancelQueuedEntry(entry: TaskEntry, error: SchedulerCancelledError): void {
    this.queue.remove(entry);

    if (this.registry.delete(entry.key)) {
      this.statsState.cancelled += 1;
      entry.controller.abort(error);
      entry.reject(error);
    }
  }

  private attachToExistingEntry<TResult>(
    promise: Promise<TResult>,
    signal: AbortSignal | undefined,
  ): Promise<TResult> {
    if (!signal) {
      return promise;
    }

    if (signal.aborted) {
      this.statsState.cancelledWaiters += 1;
      return Promise.reject(new SchedulerCancelledError('Deduplicated task wait was cancelled'));
    }

    return new Promise<TResult>((resolve, reject) => {
      const cleanup = () => signal.removeEventListener('abort', abortListener);
      const abortListener = () => {
        cleanup();
        this.statsState.cancelledWaiters += 1;
        reject(new SchedulerCancelledError('Deduplicated task wait was cancelled'));
      };

      signal.addEventListener('abort', abortListener, { once: true });
      promise.then(
        (value) => {
          cleanup();
          resolve(value);
        },
        (error: unknown) => {
          cleanup();
          reject(error);
        },
      );
    });
  }

  private resolveShutdownIfIdle(): void {
    if (this.isShuttingDown && this.active.size === 0 && this.resolveShutdown) {
      this.resolveShutdown();
      this.resolveShutdown = undefined;
    }
  }
}

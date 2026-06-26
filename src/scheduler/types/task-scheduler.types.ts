declare const taskKeyResultType: unique symbol;

export type PrimitiveTaskKey = string | number | symbol;

export type TypedTaskKey<TResult> = {
  readonly value: PrimitiveTaskKey;
  readonly [taskKeyResultType]: TResult;
};

export type TaskKey = PrimitiveTaskKey | TypedTaskKey<unknown>;

export type DelayScheduler = (delayMs: number, signal: AbortSignal) => Promise<void>;

export type RetryOptions = {
  readonly maxAttempts: number;
  readonly baseDelayMs: number;
  readonly maxDelayMs?: number;
  readonly jitterRatio?: number;
};

export type SchedulerOptions = {
  readonly concurrency: number;
  readonly retry?: Partial<RetryOptions>;
  readonly delay?: DelayScheduler;
  readonly random?: () => number;
};

export type EnqueueOptions = {
  readonly signal?: AbortSignal;
};

export type TaskContext = {
  readonly attempt: number;
  readonly signal: AbortSignal;
};

export type TaskFactory<TResult> = (context: TaskContext) => Promise<TResult> | TResult;

export type SchedulerStats = {
  readonly enqueued: number;
  readonly started: number;
  readonly deduplicated: number;
  readonly retried: number;
  readonly failed: number;
  readonly cancelled: number;
  readonly cancelledWaiters: number;
};

export type TaskEntry<TResult = unknown> = {
  readonly key: PrimitiveTaskKey;
  readonly task: TaskFactory<TResult>;
  readonly controller: AbortController;
  readonly promise: Promise<TResult>;
  resolve(value: TResult): void;
  reject(reason: unknown): void;
};

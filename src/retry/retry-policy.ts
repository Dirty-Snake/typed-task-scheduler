import { RetryOptions } from '../scheduler/types/task-scheduler.types.js';

const DEFAULT_RETRY_OPTIONS: RetryOptions = {
  maxAttempts: 3,
  baseDelayMs: 100,
  maxDelayMs: 5_000,
  jitterRatio: 0.2,
};

export class RetryPolicy {
  private readonly options: RetryOptions;
  private readonly random: () => number;

  public constructor(options: Partial<RetryOptions> | undefined, random: () => number) {
    this.options = { ...DEFAULT_RETRY_OPTIONS, ...options };
    this.random = random;

    this.validate(this.options);
  }

  public get maxAttempts(): number {
    return this.options.maxAttempts;
  }

  public getDelayMs(failedAttempt: number): number {
    const exponentialDelay = this.options.baseDelayMs * 2 ** (failedAttempt - 1);
    const cappedDelay = Math.min(exponentialDelay, this.options.maxDelayMs ?? exponentialDelay);
    const jitterRatio = this.options.jitterRatio ?? 0;
    const jitter = cappedDelay * jitterRatio * (this.random() * 2 - 1);

    return Math.max(0, Math.round(cappedDelay + jitter));
  }

  private validate(options: RetryOptions): void {
    if (!Number.isInteger(options.maxAttempts) || options.maxAttempts < 1) {
      throw new RangeError('Retry maxAttempts must be a positive integer');
    }

    if (!Number.isInteger(options.baseDelayMs) || options.baseDelayMs < 0) {
      throw new RangeError('Retry baseDelayMs must be a non-negative integer');
    }

    if (
      options.maxDelayMs !== undefined &&
      (!Number.isInteger(options.maxDelayMs) || options.maxDelayMs < 0)
    ) {
      throw new RangeError('Retry maxDelayMs must be a non-negative integer');
    }

    if (
      options.jitterRatio !== undefined &&
      (!Number.isFinite(options.jitterRatio) || options.jitterRatio < 0 || options.jitterRatio > 1)
    ) {
      throw new RangeError('Retry jitterRatio must be between 0 and 1');
    }
  }
}

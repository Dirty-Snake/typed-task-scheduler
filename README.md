# Typed Task Scheduler

Small TypeScript task scheduler for Node.js 20+.

It supports:

- configurable concurrency limit;
- in-flight deduplication by task key;
- retries with exponential backoff and jitter;
- graceful shutdown;
- basic runtime statistics.

There are no runtime dependencies. Tests use the built-in `node:test` runner.

## Structure

```text
src/
  index.ts                  # public entrypoint
  scheduler/
    task-scheduler.ts       # orchestration
    task-entry.ts           # internal task entry factory
    task-queue.ts           # FIFO queue mechanics
    task-registry.ts        # in-flight key registry
    errors/
      scheduler.errors.ts   # typed errors
    types/
      task-scheduler.types.ts # scheduler contracts and entry shape
  retry/
    retry-policy.ts         # exponential backoff, jitter and validation
  time/
    delay.ts                # abortable delay on standard timers

test/
  scheduler/                # scheduler behavior tests
  retry/                    # retry policy tests
  support/                  # shared test helpers

docs/
  ARCHITECTURE.md           # design notes, invariants and non-goals
```

## Quick Start

```bash
npm install
npm test
```

Useful commands:

```bash
npm run typecheck
npm run build
```

## Example

```ts
import { createTaskKey, TaskScheduler } from './src/index.js';

const scheduler = new TaskScheduler({
  concurrency: 4,
  retry: {
    maxAttempts: 3,
    baseDelayMs: 100,
    maxDelayMs: 2_000,
    jitterRatio: 0.2,
  },
});

const userKey = createTaskKey<User>(`user:${userId}`);

const user = await scheduler.enqueue(userKey, async ({ attempt, signal }) => {
  const response = await fetch(`https://example.com/users/${userId}`, { signal });

  if (!response.ok) {
    throw new Error(`Request failed on attempt ${attempt}`);
  }

  return response.json() as Promise<User>;
});
```

## API

### `new TaskScheduler(options)`

```ts
interface SchedulerOptions {
  readonly concurrency: number;
  readonly retry?: {
    readonly maxAttempts?: number;
    readonly baseDelayMs?: number;
    readonly maxDelayMs?: number;
    readonly jitterRatio?: number;
  };
  readonly delay?: (delayMs: number, signal: AbortSignal) => Promise<void>;
  readonly random?: () => number;
}
```

`delay` and `random` can be injected to make retry tests deterministic without mocking global timers.

### `createTaskKey<TResult>(value)`

```ts
const userKey = createTaskKey<User>('user:42');
```

Plain `string | number | symbol` keys are supported for convenience. `createTaskKey` is available when a key should carry the expected result type through the public API.

### `enqueue(key, task, options?)`

```ts
const result = await scheduler.enqueue('report:42', async ({ attempt, signal }) => {
  return buildReport({ attempt, signal });
});
```

If a task with the same key is already queued or active, the new task function is not started. Without a caller-specific `AbortSignal`, the caller receives the same underlying `Promise` as the first request.

When a deduplicated caller passes its own `AbortSignal`, the scheduler returns a wrapper promise for that caller. Aborting that signal cancels only that caller's wait. It does not cancel the shared task for other callers.

### `shutdown()`

```ts
await scheduler.shutdown();
```

After shutdown starts:

- new tasks are rejected with `SchedulerRejectedError`;
- queued tasks are cancelled with `SchedulerCancelledError`;
- active tasks are awaited and are not force-killed;
- repeated `shutdown()` calls return the same promise.

### `getStats()`

```ts
const stats = scheduler.getStats();
```

Stats fields:

- `enqueued` - accepted unique tasks;
- `started` - unique tasks actually started;
- `deduplicated` - calls attached to an existing task;
- `retried` - scheduled additional attempts after failures;
- `failed` - tasks failed after all retry attempts;
- `cancelled` - unique tasks cancelled before successful completion;
- `cancelledWaiters` - deduplicated callers whose own wait was cancelled without cancelling the shared task.

## Architecture Notes

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for responsibilities, invariants, non-goals and a distributed-version sketch.

Jitter is calculated symmetrically around the exponential delay:

```text
delay = min(baseDelayMs * 2 ^ (attempt - 1), maxDelayMs)
jitter = delay * jitterRatio * random(-1..1)
```

## Checks

Automated tests verify:

- concurrency limit;
- deduplication for active and queued in-flight tasks;
- retry success and retry exhaustion;
- deterministic backoff and jitter;
- graceful shutdown;
- queued task cancellation by `AbortSignal`;
- isolated cancellation of a deduplicated caller;
- typed-key deduplication by primitive key value;
- key reuse after task completion;
- invalid scheduler options.

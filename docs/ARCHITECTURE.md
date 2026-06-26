# Architecture Notes

This project implements an in-memory typed task scheduler for Node.js 20+.

The implementation is intentionally scoped to the assignment: single-process execution, no external queue, lock or retry libraries, and no persistence layer.

## Responsibilities

`TaskScheduler` is the orchestration layer:

- accepts tasks through `enqueue`;
- enforces concurrency;
- coordinates deduplication;
- starts queued tasks;
- owns graceful shutdown;
- updates scheduler statistics.

`TaskQueue` owns FIFO queue mechanics:

- append new entries;
- pop the next entry;
- remove a specific queued entry;
- drain pending entries during shutdown.

`createTaskEntry` owns task entry creation:

- creates the promise exposed to callers;
- captures the internal resolve and reject callbacks;
- attaches an `AbortController` to the task entry.

`TaskRegistry` owns the in-flight key index:

- stores queued and active tasks by key;
- returns an existing entry for deduplication;
- releases the key after task completion or cancellation.
- indexes typed wrapper keys by their primitive value.

`RetryPolicy` owns retry strategy:

- validates retry options;
- calculates exponential backoff;
- applies bounded jitter.

`defaultDelay` owns timer mechanics:

- waits using `setTimeout`;
- supports cancellation through `AbortSignal`.

`scheduler.errors.ts` owns typed operational errors:

- `SchedulerRejectedError`;
- `SchedulerCancelledError`.

## Module Layout

```text
src/
  index.ts
  scheduler/
    task-scheduler.ts
    task-entry.ts
    task-queue.ts
    task-registry.ts
    errors/
      scheduler.errors.ts
    types/
      task-scheduler.types.ts
  retry/
    retry-policy.ts
  time/
    delay.ts
```

The folder boundaries match runtime responsibilities:

- `scheduler` contains task lifecycle, typed scheduler contracts, typed errors and in-flight state;
- `retry` contains retry strategy;
- `time` contains timer infrastructure.

## Invariants

- A task key exists in `TaskRegistry` while the task is queued or active.
- A task key is removed from `TaskRegistry` after completion, failure or cancellation.
- A deduplicated call never starts its own task function.
- A deduplicated call without its own `AbortSignal` reuses the existing task promise.
- A deduplicated call with its own `AbortSignal` receives a wrapper promise around the shared task.
- A deduplicated caller's `AbortSignal` cancels only that caller's wait, not the shared task.
- `started` is incremented once per unique task, not once per retry attempt.
- `retried` is incremented only before an additional attempt is scheduled.
- `cancelled` counts unique task cancellations.
- `cancelledWaiters` counts cancelled deduplicated callers that did not own a task.
- Retry attempts run inside the same active slot.
- `shutdown()` is idempotent and returns the same shutdown promise after the first call.
- After shutdown starts, new tasks are rejected.
- During shutdown, queued tasks are cancelled and active tasks are awaited.
- Active tasks are not force-killed by the scheduler, but they receive an `AbortSignal`.

## Why `TaskRegistry`, not `Repository`

The key index is not a persistence boundary. It is runtime state used to deduplicate in-flight work in one process.

Calling it a repository would imply a storage abstraction with persistence concerns, such as a database, Redis, distributed locks, consistency guarantees and cross-process coordination. Those are outside the assignment and would change the problem.

`TaskRegistry` is intentionally small and explicit: it is an in-memory index of queued and active tasks.

## Retry Slot Semantics

Retries stay inside the same active slot.

This is deliberate. Returning a failed task back to the queue between attempts would create weaker guarantees:

- the task could lose its ordering;
- another task could take its slot while the original key is still in-flight;
- retry behavior would become harder to reason about;
- deduplication semantics would be more fragile.

Keeping retries in the active slot makes the lifecycle simple: one accepted unique task owns one execution slot until it resolves, rejects or is cancelled.

## Shutdown Semantics

Graceful shutdown means:

- stop accepting new tasks;
- cancel queued tasks;
- wait for active tasks;
- resolve shutdown when no active tasks remain.

The scheduler does not forcibly terminate active user code. JavaScript promises cannot be killed safely from outside. Instead, the task receives an `AbortSignal`, and cooperative task code can observe that signal to finish early.

## Non-Goals

This scheduler does not provide:

- durable task persistence;
- distributed execution across multiple Node.js processes;
- cross-process deduplication;
- priority scheduling;
- cron scheduling;
- task result caching after completion;
- structured logging or metrics export.

Those features would be reasonable in a production platform, but they require different primitives and stronger operational contracts.

## Distributed Version Sketch

A distributed version would likely need:

- Redis, PostgreSQL or another shared coordination store;
- atomic key acquisition with TTL;
- durable task states;
- worker heartbeats;
- dead-letter handling;
- idempotent task handlers;
- visibility timeouts;
- explicit observability hooks.

Those changes should be designed as a separate system rather than hidden behind the current in-memory `TaskRegistry`.

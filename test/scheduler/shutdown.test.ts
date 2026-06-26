import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  SchedulerCancelledError,
  SchedulerRejectedError,
  TaskScheduler,
} from '../../src/index.js';
import { deferred, immediateDelay } from '../support/helpers.js';

describe('TaskScheduler shutdown and cancellation', () => {
  it('gracefully shuts down: active tasks finish, queued tasks are cancelled and new tasks are rejected', async () => {
    const scheduler = new TaskScheduler({
      concurrency: 1,
      delay: immediateDelay,
    });
    const activeGate = deferred<string>();

    const activeTask = scheduler.enqueue('active', async () => activeGate.promise);
    const queuedTask = scheduler.enqueue('queued', async () => 'queued-result');
    const shutdownPromise = scheduler.shutdown();
    const rejectedTask = scheduler.enqueue('after-shutdown', async () => 'never');

    await assert.rejects(queuedTask, SchedulerCancelledError);
    await assert.rejects(rejectedTask, SchedulerRejectedError);

    activeGate.resolve('active-result');

    assert.equal(await activeTask, 'active-result');
    await shutdownPromise;

    const stats = scheduler.getStats();
    assert.equal(stats.enqueued, 2);
    assert.equal(stats.cancelled, 1);
    assert.equal(stats.started, 1);
  });

  it('cancels a queued task by AbortSignal', async () => {
    const scheduler = new TaskScheduler({
      concurrency: 1,
      delay: immediateDelay,
    });
    const activeGate = deferred<string>();
    const queuedController = new AbortController();

    const activeTask = scheduler.enqueue('active', async () => activeGate.promise);
    const queuedTask = scheduler.enqueue(
      'queued',
      async () => 'queued-result',
      { signal: queuedController.signal },
    );

    queuedController.abort();

    await assert.rejects(queuedTask, SchedulerCancelledError);

    activeGate.resolve('active-result');

    assert.equal(await activeTask, 'active-result');
    assert.equal(scheduler.getStats().cancelled, 1);
    assert.equal(scheduler.getStats().started, 1);
  });

  it('cancels only the deduplicated waiter when its AbortSignal is aborted', async () => {
    const scheduler = new TaskScheduler({
      concurrency: 1,
      delay: immediateDelay,
    });
    const gate = deferred<string>();
    const deduplicatedController = new AbortController();
    let runs = 0;

    const firstTask = scheduler.enqueue('same-key', async () => {
      runs += 1;
      return gate.promise;
    });
    const deduplicatedTask = scheduler.enqueue(
      'same-key',
      async () => 'unused',
      { signal: deduplicatedController.signal },
    );

    deduplicatedController.abort();
    await assert.rejects(deduplicatedTask, SchedulerCancelledError);

    gate.resolve('shared-result');

    assert.equal(await firstTask, 'shared-result');
    assert.equal(runs, 1);
    assert.equal(scheduler.getStats().deduplicated, 1);
    assert.equal(scheduler.getStats().cancelled, 0);
    assert.equal(scheduler.getStats().cancelledWaiters, 1);
  });

  it('rejects an active task if its AbortSignal is aborted before it resolves', async () => {
    const scheduler = new TaskScheduler({
      concurrency: 1,
      delay: immediateDelay,
    });
    const controller = new AbortController();
    const gate = deferred<string>();

    const task = scheduler.enqueue(
      'active-abort',
      async () => gate.promise,
      { signal: controller.signal },
    );

    controller.abort();
    gate.resolve('ignored-result');

    await assert.rejects(task, SchedulerCancelledError);
    assert.equal(scheduler.getStats().cancelled, 1);
  });
});

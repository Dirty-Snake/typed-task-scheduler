import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createTaskKey, TaskScheduler } from '../../src/index.js';
import { deferred, immediateDelay } from '../support/helpers.js';

describe('TaskScheduler deduplication', () => {
  it('deduplicates concurrent requests with the same key', async () => {
    const scheduler = new TaskScheduler({
      concurrency: 4,
      delay: immediateDelay,
    });
    const gate = deferred<string>();
    let runs = 0;

    const first = scheduler.enqueue('same-key', async () => {
      runs += 1;
      return gate.promise;
    });
    const second = scheduler.enqueue('same-key', async () => 'unused-1');
    const third = scheduler.enqueue('same-key', async () => 'unused-2');

    gate.resolve('shared-result');

    assert.equal(await first, 'shared-result');
    assert.equal(await second, 'shared-result');
    assert.equal(await third, 'shared-result');
    assert.equal(runs, 1);
    assert.equal(scheduler.getStats().deduplicated, 2);
  });

  it('deduplicates queued requests before the queued task starts', async () => {
    const scheduler = new TaskScheduler({
      concurrency: 1,
      delay: immediateDelay,
    });
    const activeGate = deferred<string>();
    const queuedGate = deferred<string>();
    let queuedRuns = 0;

    const activeTask = scheduler.enqueue('active-key', async () => activeGate.promise);
    const queuedFirst = scheduler.enqueue('queued-key', async () => {
      queuedRuns += 1;
      return queuedGate.promise;
    });
    const queuedSecond = scheduler.enqueue('queued-key', async () => 'unused');

    assert.equal(scheduler.getStats().deduplicated, 1);
    assert.equal(queuedRuns, 0);

    activeGate.resolve('active-result');
    assert.equal(await activeTask, 'active-result');

    queuedGate.resolve('queued-result');
    assert.equal(await queuedFirst, 'queued-result');
    assert.equal(await queuedSecond, 'queued-result');
    assert.equal(queuedRuns, 1);
  });

  it('deduplicates typed keys by their primitive value', async () => {
    const scheduler = new TaskScheduler({
      concurrency: 1,
      delay: immediateDelay,
    });
    const firstKey = createTaskKey<string>('typed-key');
    const secondKey = createTaskKey<string>('typed-key');
    let runs = 0;

    const first = scheduler.enqueue(firstKey, async () => {
      runs += 1;
      return 'typed-result';
    });
    const second = scheduler.enqueue(secondKey, async () => 'unused');

    assert.equal(await first, 'typed-result');
    assert.equal(await second, 'typed-result');
    assert.equal(runs, 1);
    assert.equal(scheduler.getStats().deduplicated, 1);
  });

  it('allows the same key to be enqueued again after previous task completed', async () => {
    const scheduler = new TaskScheduler({
      concurrency: 1,
      delay: immediateDelay,
    });
    let runs = 0;

    const first = await scheduler.enqueue('reusable-key', async () => {
      runs += 1;
      return 'first';
    });
    const second = await scheduler.enqueue('reusable-key', async () => {
      runs += 1;
      return 'second';
    });

    assert.equal(first, 'first');
    assert.equal(second, 'second');
    assert.equal(runs, 2);
    assert.equal(scheduler.getStats().enqueued, 2);
    assert.equal(scheduler.getStats().deduplicated, 0);
  });
});

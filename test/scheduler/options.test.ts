import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { SchedulerRejectedError, TaskScheduler } from '../../src/index.js';
import { immediateDelay } from '../support/helpers.js';

describe('TaskScheduler options and lifecycle basics', () => {
  it('validates concurrency option', () => {
    assert.throws(
      () =>
        new TaskScheduler({
          concurrency: 0,
          delay: immediateDelay,
        }),
      RangeError,
    );
  });

  it('shuts down an empty scheduler', async () => {
    const scheduler = new TaskScheduler({
      concurrency: 1,
      delay: immediateDelay,
    });

    const firstShutdown = scheduler.shutdown();
    const secondShutdown = scheduler.shutdown();

    assert.equal(firstShutdown, secondShutdown);
    await firstShutdown;
    await assert.rejects(
      scheduler.enqueue('after-empty-shutdown', async () => 'never'),
      SchedulerRejectedError,
    );
    assert.deepEqual(scheduler.getStats(), {
      enqueued: 0,
      started: 0,
      deduplicated: 0,
      retried: 0,
      failed: 0,
      cancelled: 0,
      cancelledWaiters: 0,
    });
  });
});

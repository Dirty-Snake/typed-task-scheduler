import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { TaskScheduler } from '../../src/index.js';

describe('TaskScheduler retries', () => {
  it('retries failed tasks with growing exponential delays and jitter', async () => {
    const delays: number[] = [];
    const scheduler = new TaskScheduler({
      concurrency: 1,
      retry: {
        maxAttempts: 4,
        baseDelayMs: 100,
        maxDelayMs: 1_000,
        jitterRatio: 0.1,
      },
      random: () => 1,
      delay: async (delayMs) => {
        delays.push(delayMs);
      },
    });
    let attempts = 0;

    const result = await scheduler.enqueue('retry-key', async ({ attempt }) => {
      attempts = attempt;
      if (attempt < 4) {
        throw new Error(`failure-${attempt}`);
      }

      return 'ok';
    });

    assert.equal(result, 'ok');
    assert.equal(attempts, 4);
    assert.deepEqual(delays, [110, 220, 440]);
    assert.equal(scheduler.getStats().started, 1);
    assert.equal(scheduler.getStats().retried, 3);
    assert.equal(scheduler.getStats().failed, 0);
  });

  it('fails after retry attempts are exhausted', async () => {
    const delays: number[] = [];
    const scheduler = new TaskScheduler({
      concurrency: 1,
      retry: {
        maxAttempts: 3,
        baseDelayMs: 50,
        jitterRatio: 0,
      },
      delay: async (delayMs) => {
        delays.push(delayMs);
      },
    });

    await assert.rejects(
      scheduler.enqueue('always-fails', async ({ attempt }) => {
        throw new Error(`boom-${attempt}`);
      }),
      /boom-3/,
    );

    assert.deepEqual(delays, [50, 100]);
    assert.equal(scheduler.getStats().started, 1);
    assert.equal(scheduler.getStats().retried, 2);
    assert.equal(scheduler.getStats().failed, 1);
  });
});

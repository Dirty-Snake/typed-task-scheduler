import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { TaskScheduler } from '../../src/index.js';
import { immediateDelay } from '../support/helpers.js';

describe('TaskScheduler concurrency', () => {
  it('respects configured concurrency limit', async () => {
    const scheduler = new TaskScheduler({
      concurrency: 2,
      delay: immediateDelay,
    });
    let active = 0;
    let maxActive = 0;

    const tasks = Array.from({ length: 8 }, (_, index) =>
      scheduler.enqueue(`task-${index}`, async () => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await new Promise((resolve) => setTimeout(resolve, 10));
        active -= 1;
        return index;
      }),
    );

    assert.deepEqual(await Promise.all(tasks), [0, 1, 2, 3, 4, 5, 6, 7]);
    assert.equal(maxActive, 2);
    assert.equal(scheduler.getStats().enqueued, 8);
  });
});

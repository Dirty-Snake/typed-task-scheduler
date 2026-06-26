import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { RetryPolicy } from '../../src/retry/retry-policy.js';

describe('RetryPolicy', () => {
  it('calculates capped exponential delays without jitter', () => {
    const policy = new RetryPolicy(
      {
        maxAttempts: 4,
        baseDelayMs: 100,
        maxDelayMs: 250,
        jitterRatio: 0,
      },
      () => 0.5,
    );

    assert.equal(policy.maxAttempts, 4);
    assert.deepEqual([policy.getDelayMs(1), policy.getDelayMs(2), policy.getDelayMs(3)], [100, 200, 250]);
  });

  it('validates retry configuration', () => {
    assert.throws(
      () =>
        new RetryPolicy(
          {
            maxAttempts: 0,
          },
          Math.random,
        ),
      RangeError,
    );

    assert.throws(
      () =>
        new RetryPolicy(
          {
            jitterRatio: 1.5,
          },
          Math.random,
        ),
      RangeError,
    );

    assert.throws(
      () =>
        new RetryPolicy(
          {
            baseDelayMs: Number.NaN,
          },
          Math.random,
        ),
      RangeError,
    );

    assert.throws(
      () =>
        new RetryPolicy(
          {
            maxDelayMs: Number.POSITIVE_INFINITY,
          },
          Math.random,
        ),
      RangeError,
    );
  });
});

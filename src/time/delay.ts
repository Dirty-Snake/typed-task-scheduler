import { SchedulerCancelledError } from '../scheduler/errors/scheduler.errors.js';
import { DelayScheduler } from '../scheduler/types/task-scheduler.types.js';

export const defaultDelay: DelayScheduler = (delayMs, signal) => {
  if (signal.aborted) {
    return Promise.reject(new SchedulerCancelledError('Task was cancelled during retry delay'));
  }

  return new Promise<void>((resolve, reject) => {
    const cleanup = () => signal.removeEventListener('abort', abortListener);
    const timeout = setTimeout(() => {
      cleanup();
      resolve();
    }, delayMs);
    const abortListener = () => {
      clearTimeout(timeout);
      cleanup();
      reject(new SchedulerCancelledError('Task was cancelled during retry delay'));
    };

    signal.addEventListener('abort', abortListener, { once: true });
  });
};

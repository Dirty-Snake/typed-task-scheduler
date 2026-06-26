import { PrimitiveTaskKey, TaskEntry, TaskFactory } from './types/task-scheduler.types.js';

export const createTaskEntry = <TResult>(
  key: PrimitiveTaskKey,
  task: TaskFactory<TResult>,
  controller = new AbortController(),
): TaskEntry<TResult> => {
  let resolve!: (value: TResult) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<TResult>((promiseResolve, promiseReject) => {
    resolve = promiseResolve;
    reject = promiseReject;
  });

  return {
    key,
    task,
    controller,
    promise,
    resolve,
    reject,
  };
};

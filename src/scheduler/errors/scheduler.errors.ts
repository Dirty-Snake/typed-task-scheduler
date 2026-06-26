export class SchedulerRejectedError extends Error {
  public constructor(message = 'Scheduler is shutting down and does not accept new tasks') {
    super(message);
    this.name = 'SchedulerRejectedError';
  }
}

export class SchedulerCancelledError extends Error {
  public constructor(message = 'Task was cancelled before execution') {
    super(message);
    this.name = 'SchedulerCancelledError';
  }
}

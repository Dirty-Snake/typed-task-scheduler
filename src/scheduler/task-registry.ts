
import {PrimitiveTaskKey, TaskEntry} from './types/task-scheduler.types.js';

export class TaskRegistry {
  private readonly entriesByKey = new Map<PrimitiveTaskKey, TaskEntry>();

  public get<TResult>(key: PrimitiveTaskKey): TaskEntry<TResult> | undefined {
    return this.entriesByKey.get(key) as TaskEntry<TResult> | undefined;
  }

  public add(entry: TaskEntry): void {
    this.entriesByKey.set(entry.key, entry);
  }

  public delete(key: PrimitiveTaskKey): boolean {
    return this.entriesByKey.delete(key);
  }
}

import {TaskEntry} from "./types/task-scheduler.types.js";


export class TaskQueue {
  private readonly entries: TaskEntry[] = [];
  private head = 0;

  public get size(): number {
    return this.entries.length - this.head;
  }

  public enqueue(entry: TaskEntry): void {
    this.entries.push(entry);
  }

  public dequeue(): TaskEntry | undefined {
    if (this.size === 0) {
      return undefined;
    }

    const entry = this.entries[this.head];
    this.head += 1;

    if (this.head > 64 && this.head * 2 >= this.entries.length) {
      this.entries.splice(0, this.head);
      this.head = 0;
    }

    return entry;
  }

  public remove(entry: TaskEntry): boolean {
    const index = this.entries.indexOf(entry, this.head);
    if (index < 0) {
      return false;
    }

    this.entries.splice(index, 1);
    return true;
  }

  public drain(): TaskEntry[] {
    const drainedEntries = this.entries.slice(this.head);
    this.entries.length = 0;
    this.head = 0;

    return drainedEntries;
  }
}

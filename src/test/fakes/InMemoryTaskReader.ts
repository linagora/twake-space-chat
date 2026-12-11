import {
  type TaskReader,
  type TaskRef,
  type TaskSummary
} from '@/application/ports/TaskReader'

/**
 * Twake Tasks as the port shows it: the tasks a test gives, by
 * `<boardId>/<key>`; any other is not there. `fails` makes every read reject,
 * as a server down does.
 */
export class InMemoryTaskReader implements TaskReader {
  /** Every read asked for, in order. */
  readonly asked: TaskRef[] = []
  fails = false
  readonly #tasks: Map<string, TaskSummary>

  constructor(tasks: Record<string, TaskSummary> = {}) {
    this.#tasks = new Map(Object.entries(tasks))
  }

  readTask({ boardId, key }: TaskRef): Promise<TaskSummary | null> {
    this.asked.push({ boardId, key })
    if (this.fails) return Promise.reject(new Error('Tasks is down'))
    return Promise.resolve(this.#tasks.get(`${boardId}/${key}`) ?? null)
  }
}

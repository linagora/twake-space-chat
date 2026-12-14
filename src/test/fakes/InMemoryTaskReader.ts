import {
  type TaskReader,
  type TaskRef,
  type TaskSummary
} from '@/application/ports/TaskReader'

/**
 * Twake Tasks as the port shows it: the tasks a test gives, by
 * `<boardId>/<key>`; any other is not there. `fails` makes every read reject,
 * as a server down does. `edit` is Tasks changing a task, as the editor of
 * the same Tasks (`InMemoryTaskEditor`) or a colleague does: a later read
 * says it.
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

  /** Changes the task of this id, whichever its key; nothing if none has it. */
  edit(
    boardId: string,
    taskId: string,
    change: (task: TaskSummary) => TaskSummary
  ): void {
    for (const [line, task] of this.#tasks)
      if (line.startsWith(`${boardId}/`) && task.id === taskId)
        this.#tasks.set(line, change(task))
  }
}

import {
  type TaskReader,
  type TaskRef,
  type TaskSummary
} from '@/application/ports/TaskReader'

export class InMemoryTaskReader implements TaskReader {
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

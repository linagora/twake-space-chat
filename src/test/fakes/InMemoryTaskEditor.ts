import {
  type TaskEditor,
  type TaskOptions
} from '@/application/ports/TaskEditor'

import { type InMemoryTaskReader } from './InMemoryTaskReader'

/**
 * Twake Tasks as the editor port shows it: the boards a test gives, with
 * their sections and the members Tasks accepts as assignees; any other board
 * refuses. Every call asked for is kept, in order, even a refused one.
 * `fails` makes every call reject, as a server down or a refusal does.
 * Given the reader of the same Tasks, what it saves is what the reader then
 * says: the section (id and name) and the assignees of the task.
 */
export class InMemoryTaskEditor implements TaskEditor {
  readonly optionsAsked: string[] = []
  readonly moves: {
    boardId: string
    taskId: string
    sectionId: string | null
  }[] = []
  readonly assigned: { boardId: string; taskId: string; userIds: string[] }[] =
    []
  fails = false
  readonly #boards: Map<string, TaskOptions>

  readonly #reader: InMemoryTaskReader | undefined

  constructor(
    boards: Record<string, TaskOptions> = {},
    reader?: InMemoryTaskReader
  ) {
    this.#reader = reader
    this.#boards = new Map(Object.entries(boards))
  }

  readOptions(boardId: string): Promise<TaskOptions> {
    this.optionsAsked.push(boardId)
    return this.#answer(boardId, () => undefined)
  }

  async moveTask(args: {
    boardId: string
    taskId: string
    sectionId: string | null
  }): Promise<void> {
    this.moves.push({ ...args })
    await this.#answer(args.boardId, board => {
      const { sectionId } = args
      if (sectionId !== null && !board.sections.some(s => s.id === sectionId))
        throw new Error('Not a section of the board')
      this.#reader?.edit(args.boardId, args.taskId, task => ({
        ...task,
        sectionId,
        status: board.sections.find(s => s.id === sectionId)?.name ?? null
      }))
    })
  }

  async setAssignees(args: {
    boardId: string
    taskId: string
    userIds: string[]
  }): Promise<void> {
    this.assigned.push({ ...args, userIds: [...args.userIds] })
    await this.#answer(args.boardId, board => {
      for (const userId of args.userIds)
        if (!board.members.some(m => m.userId === userId))
          throw new Error('Not a member of the board')
      this.#reader?.edit(args.boardId, args.taskId, task => ({
        ...task,
        assignees: args.userIds.flatMap(userId =>
          board.members.filter(m => m.userId === userId)
        )
      }))
    })
  }

  #answer(
    boardId: string,
    check: (board: TaskOptions) => void
  ): Promise<TaskOptions> {
    const board = this.#boards.get(boardId)
    if (this.fails || !board) return Promise.reject(new Error('Refused'))
    try {
      check(board)
    } catch (error) {
      return Promise.reject(
        error instanceof Error ? error : new Error('Refused')
      )
    }
    return Promise.resolve(board)
  }
}

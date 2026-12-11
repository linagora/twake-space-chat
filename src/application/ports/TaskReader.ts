/** A task of Twake Tasks: the board it is on and its key (`CHAT-12`). */
export interface TaskRef {
  boardId: string
  key: string
}

/** What a card under a message shows of a task. */
export interface TaskSummary {
  key: string
  title: string
  /** The name of its column; null when it is in none. */
  status: string | null
  done: boolean
  assignees: { displayName: string }[]
  /** `YYYY-MM-DD`, or null. */
  dueDate: string | null
}

/**
 * Twake Tasks, read for the card of a task under a message. The reader's own
 * browser asks, with their Twake SSO token: never the homeserver (D211).
 */
export interface TaskReader {
  /**
   * The task, or null for any failure: not there, not visible to the reader,
   * Tasks down, no SSO. The two first are never told apart.
   */
  readTask: (ref: TaskRef) => Promise<TaskSummary | null>
}

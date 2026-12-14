/** What a board of Twake Tasks offers a card to choose from. */
export interface TaskOptions {
  /** The sections of the board, in board order. */
  sections: { id: string; name: string }[]
  /** Exactly who Tasks accepts as an assignee of a task of the board. */
  members: { userId: string; displayName: string }[]
}

/**
 * Twake Tasks, written by the card of a task under a message: the section
 * of a task and its assignees. The reader's own browser asks, with their
 * Twake SSO token. Unlike the reader, every failure rejects, so that the
 * card can put the old value back and say so.
 */
export interface TaskEditor {
  /** The sections and the members of a board, for the menus of the card. */
  readOptions: (boardId: string) => Promise<TaskOptions>
  /** Moves a task into a section; null: into none. */
  moveTask: (args: {
    boardId: string
    taskId: string
    sectionId: string | null
  }) => Promise<void>
  /** Replaces the assignees of a task by these people. */
  setAssignees: (args: {
    boardId: string
    taskId: string
    userIds: string[]
  }) => Promise<void>
}

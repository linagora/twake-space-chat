export interface TaskOptions {
  sections: { id: string; name: string }[]
  members: { userId: string; displayName: string }[]
}

export interface TaskEditor {
  readOptions: (boardId: string) => Promise<TaskOptions>
  moveTask: (args: {
    boardId: string
    taskId: string
    sectionId: string | null
  }) => Promise<void>
  setAssignees: (args: {
    boardId: string
    taskId: string
    userIds: string[]
  }) => Promise<void>
}

export interface TaskRef {
  boardId: string
  key: string
}

export interface TaskSummary {
  key: string
  title: string
  status: string | null
  done: boolean
  assignees: { displayName: string; userId: string | null }[]
  dueDate: string | null
  id: string | null
  sectionId: string | null
  estimate: number | null
  canEdit: boolean
  canMove: boolean
}

export interface TaskReader {
  readTask: (ref: TaskRef) => Promise<TaskSummary | null>
}

import { type CreatedTask, type TaskDraft } from '@/domain/task'

export type { CreatedTask, TaskDraft }

export interface TaskCreateEvents {
  onReady: () => void
  onHideCross: () => void
}

export interface TaskCreator {
  isSignedIn: () => boolean
  signIn: () => Promise<void>
  create: (
    container: HTMLElement,
    draft: TaskDraft,
    events: TaskCreateEvents
  ) => Promise<CreatedTask | null>
  stop: () => void
}

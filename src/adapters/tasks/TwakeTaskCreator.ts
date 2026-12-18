import {
  ShownIntent,
  type WorkplaceStack
} from '@/adapters/drive/WorkplaceStack'
import {
  type TaskCreateEvents,
  type TaskCreator
} from '@/application/ports/TaskCreator'
import {
  type CreatedTask,
  readCreatedTask,
  type TaskDraft
} from '@/domain/task'

export const READY_TIMEOUT_MS = 30_000

export class TwakeTaskCreator implements TaskCreator {
  readonly #stack: WorkplaceStack
  readonly #intent: ShownIntent

  constructor(stack: WorkplaceStack) {
    this.#stack = stack
    this.#intent = new ShownIntent(stack, 'com.twake.tasks', READY_TIMEOUT_MS)
  }

  isSignedIn(): boolean {
    return this.#intent.isSignedIn()
  }

  signIn(): Promise<void> {
    return this.#stack.signIn()
  }

  async create(
    container: HTMLElement,
    { title, description }: TaskDraft,
    events: TaskCreateEvents
  ): Promise<CreatedTask | null> {
    const result = await this.#intent.start(
      container,
      { title, description },
      events
    )
    return readCreatedTask(result)
  }

  stop(): void {
    this.#intent.stop()
  }
}

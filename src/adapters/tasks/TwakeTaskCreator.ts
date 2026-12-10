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

/**
 * How long Twake Tasks has to show its form (`readyToUse`): without the
 * embedded app URL of Tasks on the stack, or when its page fails, it never
 * does
 */
export const READY_TIMEOUT_MS = 30_000

/**
 * The form of Twake Tasks for a new task (ToM-Private#13), a Cozy intent
 * (CREATE com.twake.tasks, data `{ title, description }`, any other shape
 * fails it) that the stack of the workplace sends to Tasks, as the composer
 * of Twake Mail (D65). Tasks gives back the task saved, or null when the
 * form was closed without saving.
 *
 * Used by: wireChatApp.
 */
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

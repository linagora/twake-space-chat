import {
  ShownIntent,
  type WorkplaceStack
} from '@/adapters/drive/WorkplaceStack'
import {
  type CreatedDoc,
  type DocsDraft,
  type DocsEvents,
  type DocsIntents
} from '@/application/ports/DocsIntents'
import { readCreatedDoc } from '@/domain/docs'

/**
 * How long Twake Docs has to show its page (`readyToUse`): without the
 * intents of Docs on the stack, or when its page fails, it never does
 */
export const READY_TIMEOUT_MS = 30_000

const TYPE = 'application/vnd.twake.docs'

/**
 * Twake Docs as two Cozy intents that the stack of the workplace sends to
 * Docs, as the form of Twake Tasks: CREATE, data `{ title, content }`
 * (markdown), which gives back `{ id, url }` or null when cancelled, and
 * OPEN, data `{ url }` (the link as written in the message), which never
 * gives back a document: the dialog is closed by Chat or by Docs.
 */
export class TwakeDocs implements DocsIntents {
  readonly #stack: WorkplaceStack
  readonly #docsUrl: string
  readonly #creation: ShownIntent
  readonly #opening: ShownIntent

  /** `docsUrl`: where Docs is served (TWAKE_DOCS_URL), the base of its links. */
  constructor(stack: WorkplaceStack, docsUrl: string) {
    this.#stack = stack
    this.#docsUrl = docsUrl
    this.#creation = new ShownIntent(stack, TYPE, READY_TIMEOUT_MS)
    this.#opening = new ShownIntent(stack, TYPE, READY_TIMEOUT_MS, 'OPEN')
  }

  isSignedIn(): boolean {
    return this.#creation.isSignedIn()
  }

  signIn(): Promise<void> {
    return this.#stack.signIn()
  }

  async create(
    container: HTMLElement,
    { title, content }: DocsDraft,
    events: DocsEvents
  ): Promise<CreatedDoc | null> {
    const result = await this.#creation.start(
      container,
      { title, content },
      events
    )
    if (result === null || result === undefined) return null
    const doc = readCreatedDoc(result, this.#docsUrl)
    if (doc === null) throw new Error('invalid_result')
    return doc
  }

  async open(
    container: HTMLElement,
    url: string,
    events: DocsEvents
  ): Promise<void> {
    await this.#opening.start(container, { url }, events)
  }

  /** One dialog at a time: whichever of the two is shown goes. */
  stop(): void {
    this.#creation.stop()
    this.#opening.stop()
  }
}

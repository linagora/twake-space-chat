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

export const READY_TIMEOUT_MS = 30_000

const TYPE = 'application/vnd.twake.docs'

export class TwakeDocs implements DocsIntents {
  readonly #stack: WorkplaceStack
  readonly #docsUrl: string
  readonly #creation: ShownIntent
  readonly #opening: ShownIntent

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

  stop(): void {
    this.#creation.stop()
    this.#opening.stop()
  }
}

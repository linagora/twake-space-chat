import {
  type AssistantContext,
  type AssistantPanel,
  type AssistantPanelEvents
} from '@/application/ports/AssistantPanel'

/** One showing of the assistant: what it was given, until it ends. */
export interface Showing {
  container: HTMLElement
  context: AssistantContext
  signal: AbortSignal
}

/**
 * Twake Assistant as the port shows it: stays open until the test ends it
 * (the user closes it in its header, it fails, or the signal aborts).
 */
export class InMemoryAssistantPanel implements AssistantPanel {
  /** Every showing asked, the first first. */
  readonly shown: Showing[] = []
  #events: AssistantPanelEvents | null = null
  #signal: AbortSignal | null = null
  #end: { resolve: () => void; reject: (error: Error) => void } | null = null

  open(
    container: HTMLElement,
    context: AssistantContext,
    events: AssistantPanelEvents,
    signal: AbortSignal
  ): Promise<void> {
    this.shown.push({ container, context, signal })
    this.#events = events
    this.#signal = signal
    return new Promise<void>((resolve, reject) => {
      this.#end = { resolve, reject }
      signal.addEventListener('abort', () => {
        resolve()
      })
    })
  }

  /** The assistant shows and can be used. */
  ready(): void {
    this.#events?.onReady()
  }

  /** The user picks « Insert » under an answer. */
  insert(text: string): void {
    // As the adapter: an answer that comes after the closing is not inserted
    if (this.#signal?.aborted) return
    this.#events?.onInsert(text)
  }

  /** The user closes the assistant from its own header. */
  closeByUser(): void {
    this.#end?.resolve()
  }

  /** The assistant cannot show. */
  fail(message = 'not_ready'): void {
    this.#end?.reject(new Error(message))
  }
}

import {
  type AssistantContext,
  type AssistantPanel,
  type AssistantPanelEvents
} from '@/application/ports/AssistantPanel'

export interface Showing {
  container: HTMLElement
  context: AssistantContext
  signal: AbortSignal
}

export class InMemoryAssistantPanel implements AssistantPanel {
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

  ready(): void {
    this.#events?.onReady()
  }

  insert(text: string): void {
    if (this.#signal?.aborted) return
    this.#events?.onInsert(text)
  }

  closeByUser(): void {
    this.#end?.resolve()
  }

  fail(message = 'not_ready'): void {
    this.#end?.reject(new Error(message))
  }
}

import {
  ShownIntent,
  type WorkplaceStack
} from '@/adapters/drive/WorkplaceStack'
import {
  type AssistantContext,
  type AssistantPanel,
  type AssistantPanelEvents
} from '@/application/ports/AssistantPanel'

export const READY_TIMEOUT_MS = 60_000

const INSERT = 'insert'

export function insertedText(result: unknown): string | null {
  if (typeof result !== 'object' || result === null) return null
  const { answerAction, text } = result as Record<string, unknown>
  return answerAction === INSERT && typeof text === 'string' ? text : null
}

export function intentDataOf(
  context: AssistantContext
): Record<string, unknown> {
  const { content, suggestions, insertLabel, theme } = context
  return {
    content,
    suggestions: suggestions.map(suggestion => ({
      ...suggestion,
      label: suggestion.message
    })),
    answerActions: insertLabel ? [{ name: INSERT, label: insertLabel }] : [],
    documents: false,
    theme: { type: theme }
  }
}

export class TwakeAssistantPanel implements AssistantPanel {
  readonly #stack: WorkplaceStack

  constructor(stack: WorkplaceStack) {
    this.#stack = stack
  }

  async open(
    container: HTMLElement,
    context: AssistantContext,
    events: AssistantPanelEvents,
    signal: AbortSignal
  ): Promise<void> {
    if (!this.#stack.isSignedIn()) await this.#stack.signIn()
    if (signal.aborted) return
    const intent = new ShownIntent(
      this.#stack,
      'io.cozy.ai.chat.conversations',
      READY_TIMEOUT_MS,
      'OPEN'
    )
    const stop = (): void => {
      intent.stop()
    }
    signal.addEventListener('abort', stop, { once: true })
    try {
      await intent.start(container, intentDataOf(context), {
        onHideCross: () => undefined,
        onReady: events.onReady,
        onResult: result => {
          const text = insertedText(result)
          if (text !== null && !signal.aborted) events.onInsert(text)
        }
      })
    } finally {
      signal.removeEventListener('abort', stop)
    }
  }
}

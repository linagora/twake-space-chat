import {
  ShownIntent,
  type WorkplaceStack
} from '@/adapters/drive/WorkplaceStack'
import {
  type AssistantContext,
  type AssistantPanel,
  type AssistantPanelEvents
} from '@/application/ports/AssistantPanel'

/** A frame that never says it shows fails, instead of loading for ever. */
export const READY_TIMEOUT_MS = 60_000

const INSERT = 'insert'

/** The answer the user hands to Chat; null for any other result. */
export function insertedText(result: unknown): string | null {
  if (typeof result !== 'object' || result === null) return null
  const { answerAction, text } = result as Record<string, unknown>
  return answerAction === INSERT && typeof text === 'string' ? text : null
}

/** The data of the intent (twake-assistant docs/assistant-intent.md). */
export function intentDataOf(
  context: AssistantContext
): Record<string, unknown> {
  const { content, suggestions, insertLabel, theme } = context
  return {
    content,
    // Without a label the chip shows the name
    suggestions: suggestions.map(suggestion => ({
      ...suggestion,
      label: suggestion.message
    })),
    answerActions: insertLabel ? [{ name: INSERT, label: insertLabel }] : [],
    // The messages alone; the user turns their documents on in the assistant
    documents: false,
    theme: { type: theme }
  }
}

/**
 * Twake Assistant in the side pane, the intent the stack of the workplace
 * sends to it, as Twake Drive and Twake Space open it.
 */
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
    // One per opening: a panel closed late never stops the one after it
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
        // The assistant has its own close button in its header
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

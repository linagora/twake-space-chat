/** A chip above the field of the assistant: a request in one click. */
export interface AssistantSuggestion {
  name: string
  /** The request sent, in the language of the user: the chip shows it too. */
  message: string
  /** How to answer it, for the model, in English. */
  instructions: string
}

/** What the assistant is given when it opens. */
export interface AssistantContext {
  /** The text it works on; it knows nothing else of Chat. */
  content: string
  suggestions: readonly AssistantSuggestion[]
  /** The button under each answer that hands it to Chat; null: none. */
  insertLabel: string | null
  theme: 'light' | 'dark'
}

export interface AssistantPanelEvents {
  /** It shows and can be used. */
  onReady: () => void
  /** The user hands an answer to Chat, in Markdown. */
  onInsert: (text: string) => void
}

/**
 * Twake Assistant, a Cozy intent (OPEN io.cozy.ai.chat.conversations) shown
 * in the side pane of a room (D933).
 */
export interface AssistantPanel {
  /**
   * Shows the assistant in `container`, signed in to the Twake SSO first when
   * needed (a hidden frame, never a popup, D892). Resolves once the user
   * closes it or `signal` aborts, which removes it; rejects when it cannot
   * show.
   */
  open: (
    container: HTMLElement,
    context: AssistantContext,
    events: AssistantPanelEvents,
    signal: AbortSignal
  ) => Promise<void>
}

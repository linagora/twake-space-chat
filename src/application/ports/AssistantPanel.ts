export interface AssistantSuggestion {
  name: string
  message: string
  instructions: string
}

export interface AssistantContext {
  content: string
  suggestions: readonly AssistantSuggestion[]
  insertLabel: string | null
  theme: 'light' | 'dark'
}

export interface AssistantPanelEvents {
  onReady: () => void
  onInsert: (text: string) => void
}

export interface AssistantPanel {
  open: (
    container: HTMLElement,
    context: AssistantContext,
    events: AssistantPanelEvents,
    signal: AbortSignal
  ) => Promise<void>
}

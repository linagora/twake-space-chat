import { type ScribePrompt } from '@/domain/scribe'

/** What the scribe of Twake Assistant works on (D53). */
export interface ScribeOptions {
  /** The text of the composer. */
  text: string
  /** The prompt chosen in the composer, the only one the scribe offers. */
  prompt: ScribePrompt
  /** The label of the button of an answer that replaces the text. */
  replaceLabel: string
  theme: 'light' | 'dark'
}

/**
 * The scribe of Twake Assistant: it rewrites, translates or summarizes a
 * text in its own frame, and hands back the answers the user picks.
 */
export interface Scribe {
  /** Signed in to the Twake SSO in this page: the stack takes its token. */
  isSignedIn: () => boolean
  /** Sends the user to the Twake SSO, or signs in in a popup. */
  signIn: () => Promise<void>
  /**
   * Shows the scribe in `container`; each answer the user picks to replace
   * the text goes to `onAnswer`. Resolves when the scribe goes away, rejects
   * when it cannot be opened.
   */
  open: (
    container: HTMLElement,
    options: ScribeOptions,
    onAnswer: (text: string) => void
  ) => Promise<void>
  /** Closes the scribe shown, if any. */
  stop: () => void
}

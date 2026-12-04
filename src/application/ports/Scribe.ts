import { type ScribePrompt } from '@/domain/scribe'

/**
 * The scribe of Twake Assistant: it rewrites, translates or summarizes a
 * text, through the AI of the stack of the workplace (D53).
 */
export interface Scribe {
  /** Signed in to the Twake SSO in this page: the stack takes its token. */
  isSignedIn: () => boolean
  /** Signs in to the Twake SSO in a hidden frame, never a popup (D892). */
  signIn: () => Promise<void>
  /** The host of the stack that serves the AI; null while unknown. */
  host: () => string | null
  /**
   * A text of `roomId` with `prompt` applied: a draft of the composer, or a
   * message translated for the reader alone; rejects when the room does not
   * offer the Scribe (D215) or the AI cannot answer.
   */
  rewrite: (
    roomId: string,
    prompt: ScribePrompt,
    text: string
  ) => Promise<string>
}

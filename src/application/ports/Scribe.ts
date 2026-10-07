import { type ScribePrompt } from '@/domain/scribe'

/**
 * The scribe of Twake Assistant: it rewrites, translates or summarizes a
 * text, through the AI of the stack of the workplace (D53).
 */
export interface Scribe {
  /** Signed in to the Twake SSO in this page: the stack takes its token. */
  isSignedIn: () => boolean
  /** Sends the user to the Twake SSO, or signs in in a popup. */
  signIn: () => Promise<void>
  /** The text with `prompt` applied; rejects when the AI cannot answer. */
  rewrite: (prompt: ScribePrompt, text: string) => Promise<string>
}

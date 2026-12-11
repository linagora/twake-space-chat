import { type CreatedDoc, type DocsDraft } from '@/domain/docs'

export type { CreatedDoc, DocsDraft }

export interface DocsEvents {
  /** Docs shows its page: only its own close ends it now. */
  onReady: () => void
  /** Docs draws its own close button: the dialog hides its own. */
  onHideCross: () => void
}

/**
 * Twake Docs in a dialog of Chat, two Cozy intents on `application/vnd.twake.docs`:
 * CREATE makes a document from a title and markdown, OPEN shows one.
 */
export interface DocsIntents {
  /** Signed in to the Twake SSO in this page: the stack takes its token. */
  isSignedIn: () => boolean
  /**
   * Signs in to the Twake SSO in a hidden frame, then exchanges its ID token
   * for the token of the stack; never a popup (D892). Rejects when the user
   * has no live SSO session.
   */
  signIn: () => Promise<void>
  /**
   * Makes the document of `draft`, Docs drawing its page in `container`. The
   * document made, or null when closed without one or stopped; rejects when
   * Docs cannot show its page, fails, answers with something that is not a
   * document of Docs, or has not shown in 30 s.
   */
  create: (
    container: HTMLElement,
    draft: DocsDraft,
    events: DocsEvents
  ) => Promise<CreatedDoc | null>
  /**
   * Shows the document at `url` (the link as written) in `container`. Ends
   * once Docs closes itself or is stopped; rejects as `create` does.
   */
  open: (
    container: HTMLElement,
    url: string,
    events: DocsEvents
  ) => Promise<void>
  /** Removes the page shown, if any; its promise ends. */
  stop: () => void
}

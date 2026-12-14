/** A new message the composer of Twake Mail opens with (D65). */
export interface MailDraft {
  to: readonly string[]
}

/** How the composer closed: sent, kept in the drafts, or left. */
export type MailComposeOutcome = 'sent' | 'draft' | 'cancelled'

export interface MailComposeEvents {
  /** The composer shows: the dialog stops drawing its skeleton. */
  onReady: () => void
  /** The composer shows its own close button: the dialog hides its own. */
  onHideCross: () => void
}

/**
 * The composer of Twake Mail, a Cozy intent (CREATE io.cozy.mails) shown in
 * a dialog of Chat: the user writes and sends without leaving the page.
 */
export interface MailComposer {
  /** Signed in to the Twake SSO in this page: the stack takes its token. */
  isSignedIn: () => boolean
  /**
   * Signs in to the Twake SSO in a hidden frame, then exchanges its ID token
   * for the token of the stack; never a popup (D892). Rejects when the user
   * has no live SSO session.
   */
  signIn: () => Promise<void>
  /**
   * Shows the composer in `container`, with `draft`. How it closed; rejects
   * when Twake Mail cannot be reached or refuses the message.
   */
  compose: (
    container: HTMLElement,
    draft: MailDraft,
    events: MailComposeEvents
  ) => Promise<MailComposeOutcome>
  /** Removes the composer shown, if any (its promise never settles then). */
  stop: () => void
}

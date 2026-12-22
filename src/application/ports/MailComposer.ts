export interface MailDraft {
  to: readonly string[]
}

export type MailComposeOutcome = 'sent' | 'draft' | 'cancelled'

export interface MailComposeEvents {
  onReady: () => void
  onHideCross: () => void
}

export interface MailComposer {
  isSignedIn: () => boolean
  signIn: () => Promise<void>
  compose: (
    container: HTMLElement,
    draft: MailDraft,
    events: MailComposeEvents
  ) => Promise<MailComposeOutcome>
  stop: () => void
}

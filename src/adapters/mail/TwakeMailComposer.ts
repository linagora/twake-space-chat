import {
  ShownIntent,
  type WorkplaceStack
} from '@/adapters/drive/WorkplaceStack'
import {
  type MailComposeEvents,
  type MailComposeOutcome,
  type MailComposer,
  type MailDraft
} from '@/application/ports/MailComposer'

/**
 * How long Twake Mail has to show its composer (`readyToUse`): without the
 * `mailng.embedded-app-url` flag, or when its page fails, it never does
 */
export const READY_TIMEOUT_MS = 30_000

/**
 * What Twake Mail answers (twake-mail-frontend docs/cozy-intents.md):
 * `{ status: 'sent' }`, `{ status: 'draft', draftId }`; null when cancelled.
 */
export function outcomeOf(result: unknown): MailComposeOutcome {
  if (typeof result !== 'object' || result === null) return 'cancelled'
  const status = 'status' in result ? result.status : null
  return status === 'sent' || status === 'draft' ? status : 'cancelled'
}

/**
 * The composer of Twake Mail (D65), a Cozy intent (CREATE io.cozy.mails)
 * that the stack of the workplace sends to Twake Mail, as the picker of
 * Drive (D36): the ID token of the Twake SSO is exchanged for a token of
 * the stack, which creates the intent.
 */
export class TwakeMailComposer implements MailComposer {
  readonly #stack: WorkplaceStack
  readonly #intent: ShownIntent

  constructor(stack: WorkplaceStack) {
    this.#stack = stack
    this.#intent = new ShownIntent(stack, 'io.cozy.mails', READY_TIMEOUT_MS)
  }

  isSignedIn(): boolean {
    return this.#intent.isSignedIn()
  }

  signIn(): Promise<void> {
    return this.#stack.signIn()
  }

  async compose(
    container: HTMLElement,
    draft: MailDraft,
    events: MailComposeEvents
  ): Promise<MailComposeOutcome> {
    const result = await this.#intent.start(
      container,
      { to: [...draft.to] },
      events
    )
    return outcomeOf(result)
  }

  stop(): void {
    this.#intent.stop()
  }
}

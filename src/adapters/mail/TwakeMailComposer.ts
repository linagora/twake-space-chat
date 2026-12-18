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

export const READY_TIMEOUT_MS = 30_000

export function outcomeOf(result: unknown): MailComposeOutcome {
  if (typeof result !== 'object' || result === null) return 'cancelled'
  const status = 'status' in result ? result.status : null
  return status === 'sent' || status === 'draft' ? status : 'cancelled'
}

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

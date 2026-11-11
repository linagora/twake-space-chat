import { type StartedCozyIntent } from 'cozy-interapp'

import {
  intentsOf,
  relayIntentMessages,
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
  #started: StartedCozyIntent | null = null
  /** Each compose, and each stop, starts a new run: a stopped one gives up */
  #run = 0
  /** Settles the compose shown as cancelled */
  #cancel: (() => void) | null = null

  constructor(stack: WorkplaceStack) {
    this.#stack = stack
  }

  isSignedIn(): boolean {
    return this.#stack.isSignedIn()
  }

  signIn(): Promise<void> {
    return this.#stack.signIn()
  }

  async compose(
    container: HTMLElement,
    draft: MailDraft,
    events: MailComposeEvents
  ): Promise<MailComposeOutcome> {
    this.#run += 1
    const run = this.#run
    const sdk = await this.#stack.sdk()
    // Stopped during the sign-in: no frame
    if (run !== this.#run) return 'cancelled'
    const intents = intentsOf(sdk)
    let timer: ReturnType<typeof setTimeout> | undefined
    const notReady = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(new Error('not_ready'))
      }, READY_TIMEOUT_MS)
    })
    const cancelled = new Promise<null>(resolve => {
      this.#cancel = () => {
        resolve(null)
      }
    })
    let isAbandoned = false
    const creation = intents.create('CREATE', 'io.cozy.mails', {
      to: [...draft.to]
    })
    const started = creation.start(container, {
      onHideCross: events.onHideCross,
      onReadyToUse: () => {
        clearTimeout(timer)
      }
    })
    // cozy-interapp makes the frame once the stack answered the intent, and
    // its stop does nothing before: stopped or given up meanwhile, the frame
    // goes as soon as it is made (this runs after cozy-interapp's own step)
    creation
      .then(() => {
        if (isAbandoned || run !== this.#run) started.stop()
        return null
      })
      .catch(() => null)
    this.#started = started
    const unrelay = relayIntentMessages(container)
    try {
      return outcomeOf(await Promise.race([started, notReady, cancelled]))
    } catch (error: unknown) {
      isAbandoned = true
      started.stop()
      throw error
    } finally {
      clearTimeout(timer)
      unrelay()
      if (this.#started === started) {
        this.#started = null
        this.#cancel = null
      }
    }
  }

  stop(): void {
    this.#run += 1
    this.#started?.stop()
    this.#started = null
    this.#cancel?.()
    this.#cancel = null
  }
}

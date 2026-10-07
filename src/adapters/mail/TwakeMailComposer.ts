import { createSdk, type Sdk } from '@linagora/twake-sdk'
import Intents, { type StartedCozyIntent } from 'cozy-interapp'

import { driveUrlOf, type DriveSso } from '@/adapters/drive/TwakeDrivePicker'
import {
  type MailComposeEvents,
  type MailComposeOutcome,
  type MailComposer,
  type MailDraft
} from '@/application/ports/MailComposer'

/**
 * How long Twake Mail has to show its composer (`readyToUse`): without the
 * `mail.service-url` flag, or when its page fails, it never does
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
  readonly #template: string
  readonly #sso: DriveSso
  readonly #fallbackLocalpart: string
  #started: StartedCozyIntent | null = null
  #sdk: Sdk | null = null
  /** Each compose, and each stop, starts a new run: a stopped one gives up */
  #run = 0
  /** Settles the compose shown as cancelled */
  #cancel: (() => void) | null = null

  constructor(
    /** The stack of the workplace, a template as `TWAKE_DRIVE_URL`. */
    template: string,
    sso: DriveSso,
    /** The Matrix localpart, when the SSO gives no e-mail. */
    fallbackLocalpart: string
  ) {
    this.#template = template
    this.#sso = sso
    this.#fallbackLocalpart = fallbackLocalpart
  }

  isSignedIn(): boolean {
    return this.#sso.getIdToken() !== null
  }

  async compose(
    container: HTMLElement,
    draft: MailDraft,
    events: MailComposeEvents
  ): Promise<MailComposeOutcome> {
    this.#run += 1
    const run = this.#run
    const idToken = this.#sso.getIdToken()
    if (!idToken) throw new Error('not_signed_in')
    const workplaceFqdn = this.#sso.getWorkplaceFqdn()
    if (this.#template.includes('{workplaceFqdn') && !workplaceFqdn) {
      throw new Error('no_workplace')
    }
    const stackUrl = driveUrlOf(this.#template, {
      email: this.#sso.getEmail() ?? `${this.#fallbackLocalpart}@`,
      workplaceFqdn
    })
    if (this.#sdk?.platformURL !== stackUrl) {
      this.#sdk = createSdk({ platformURL: stackUrl })
    }
    const sdk = this.#sdk
    if (sdk.status !== 'ready') await sdk.login(idToken)
    // Stopped during the sign-in: no frame
    if (run !== this.#run) return 'cancelled'
    const intents = new Intents({
      fetch: (method, path, body) =>
        sdk.fetchJSON(`/${path.replace(/^\/+/, '')}`, {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: body === undefined ? undefined : JSON.stringify(body)
        })
    })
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
    try {
      return outcomeOf(await Promise.race([started, notReady, cancelled]))
    } catch (error: unknown) {
      isAbandoned = true
      started.stop()
      throw error
    } finally {
      clearTimeout(timer)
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

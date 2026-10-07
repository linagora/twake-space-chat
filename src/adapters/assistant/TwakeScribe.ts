import { createSdk, type Sdk } from '@linagora/twake-sdk'
import Intents, { type StartedCozyIntent } from 'cozy-interapp'

import { driveUrlOf, type DriveSso } from '@/adapters/drive/TwakeDrivePicker'
import { type Scribe, type ScribeOptions } from '@/application/ports/Scribe'

/** What the scribe hands back (twake-assistant docs/assistant-intent.md). */
interface ScribeResult {
  answerAction?: string
  text?: string
}

const REPLACE = 'replace'

/**
 * The scribe of Twake Assistant, a Cozy intent (OPEN
 * io.cozy.ai.chat.conversations) shown with cozy-interapp (D53), on the
 * stack of the workplace that serves the intents of Drive (D36). The stack
 * takes the ID token of the Twake SSO in exchange for its own token.
 */
export class TwakeScribe implements Scribe {
  readonly #template: string
  readonly #sso: DriveSso
  readonly #fallbackLocalpart: string
  #started: StartedCozyIntent | null = null
  // ponytail: a token of its own, apart from the one of the Drive picker;
  // one shared sdk if the second exchange of a page shows up
  #sdk: Sdk | null = null

  constructor(template: string, sso: DriveSso, fallbackLocalpart: string) {
    this.#template = template
    this.#sso = sso
    this.#fallbackLocalpart = fallbackLocalpart
  }

  isSignedIn(): boolean {
    return this.#sso.getIdToken() !== null
  }

  signIn(): Promise<void> {
    return this.#sso.startLogin()
  }

  async open(
    container: HTMLElement,
    options: ScribeOptions,
    onAnswer: (text: string) => void
  ): Promise<void> {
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
    const intents = new Intents({
      fetch: (method, path, body) =>
        sdk.fetchJSON(`/${path.replace(/^\/+/, '')}`, {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: body === undefined ? undefined : JSON.stringify(body)
        })
    })
    const started = intents
      .create('OPEN', 'io.cozy.ai.chat.conversations', {
        content: options.text,
        answerActions: [{ name: REPLACE, label: options.replaceLabel }],
        // The prompt chosen here only, not the whole menu of the scribe
        suggestions: [{ name: options.prompt, prompt: options.prompt }],
        theme: { type: options.theme }
      })
      .start(container, {
        onResult: result => {
          const { answerAction, text } = (result ?? {}) as ScribeResult
          if (answerAction === REPLACE && typeof text === 'string') {
            onAnswer(text)
          }
        }
      })
    this.#started = started
    try {
      await started
    } finally {
      if (this.#started === started) this.#started = null
    }
  }

  stop(): void {
    this.#started?.stop()
    this.#started = null
  }
}

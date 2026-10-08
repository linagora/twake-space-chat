import { createSdk, type Sdk } from '@linagora/twake-sdk'

import { driveUrlOf, type DriveSso } from '@/adapters/drive/TwakeDrivePicker'
import { type Scribe } from '@/application/ports/Scribe'
import { type ScribePrompt } from '@/domain/scribe'

import { scribeMessages } from './scribePrompts'

/** What the stack answers, in the format of OpenAI (cozy-stack docs/ai.md). */
interface Completion {
  choices?: { message?: { content?: string | null } }[]
}

/**
 * The scribe of Twake Assistant: the prompts of linagora/ai-prompts sent to
 * `POST /ai/v1/chat/completions` of the stack of the workplace that serves
 * the intents of Drive (D36, D53). The stack takes the ID token of the
 * Twake SSO in exchange for its own token.
 */
export class TwakeScribe implements Scribe {
  readonly #template: string
  readonly #sso: DriveSso
  readonly #fallbackLocalpart: string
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

  async rewrite(prompt: ScribePrompt, text: string): Promise<string> {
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
    const completion = await sdk.fetchJSON<Completion>(
      '/ai/v1/chat/completions',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: scribeMessages(prompt, text) })
      }
    )
    const answer = completion.choices?.[0]?.message?.content?.trim()
    if (!answer) throw new Error('no_answer')
    return answer
  }
}

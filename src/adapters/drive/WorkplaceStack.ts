import { createSdk, type Sdk } from '@linagora/twake-sdk'
import Intents from 'cozy-interapp'

/** What the stack of the workplace needs of the Twake SSO session. */
export interface DriveSso {
  getIdToken: () => string | null
  getEmail: () => string | null
  getWorkplaceFqdn: () => string | null
  /** The SSO in a popup: the page, and the text being written, stay. */
  startLoginInPopup: () => Promise<void>
  /** The SSO in a hidden frame; rejects when the user has no live session. */
  startLoginSilently: () => Promise<void>
}

/**
 * The Twake workplace of the user, whose stack serves the API of Drive (the
 * token exchange, the intents; the picker itself comes from the Drive app,
 * `<first label>-drive.<domain>`, which the intent names). A template as
 * Twake Calendar's (RFC 6570 style): `{workplaceFqdn}` is the host of the
 * `workplaceFqdn` claim, `{workplaceFqdn.localpart}` its first label,
 * `{workplaceFqdn.domain}` the rest, `{localpart}` the e-mail before « @ ».
 */
export function driveUrlOf(
  template: string,
  user: { email: string; workplaceFqdn: string | null }
): string {
  const [first = '', ...rest] = (user.workplaceFqdn ?? '').split('.')
  return template
    .replace(/\{workplaceFqdn\}/g, user.workplaceFqdn ?? '')
    .replace(/\{workplaceFqdn\.localpart\}/g, first)
    .replace(/\{workplaceFqdn\.domain\}/g, rest.join('.'))
    .replace(/\{localpart\}/g, user.email.split('@')[0] ?? '')
}

/**
 * The stack of the workplace, shared by Drive (D36), the scribe (D53) and
 * Twake Mail (D65): it takes the ID token of the Twake SSO in exchange for
 * its own token, once per page, refreshed on a 401.
 */
export class WorkplaceStack {
  readonly #template: string
  readonly #sso: DriveSso
  readonly #fallbackLocalpart: string
  #sdk: Sdk | null = null
  #login: Promise<void> | null = null

  constructor(
    /** A template as `TWAKE_DRIVE_URL`. */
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
    // Once exchanged, the stack's token renews itself: no ID token needed
    return this.#sdk?.status === 'ready' || this.#sso.getIdToken() !== null
  }

  // Kept for the life of the page (a reload starts over).
  #silentRefused = false

  async signIn(): Promise<void> {
    // After a refusal the fallback popup opened after an await and may have been blocked:
    // the next click opens it at once, within the click.
    if (this.#silentRefused) {
      return this.#sso.startLoginInPopup()
    }
    // A popup with a live session would flash open and shut: try the hidden frame first.
    try {
      await this.#sso.startLoginSilently()
      // eslint-disable-next-line no-restricted-syntax -- expected: no live session means the popup asks the user
    } catch {
      this.#silentRefused = true
      return this.#sso.startLoginInPopup()
    }
  }

  /** The URL of the stack; null while the workplace is unknown. */
  #stackUrl(): string | null {
    const workplaceFqdn = this.#sso.getWorkplaceFqdn()
    if (this.#template.includes('{workplaceFqdn') && !workplaceFqdn) {
      return null
    }
    return driveUrlOf(this.#template, {
      email: this.#sso.getEmail() ?? `${this.#fallbackLocalpart}@`,
      workplaceFqdn
    })
  }

  /** The host of the stack, for what tells where data goes; null if unknown. */
  host(): string | null {
    const url = this.#stackUrl()
    try {
      return url === null ? null : new URL(url).host
    } catch {
      return null
    }
  }

  /** The client of the stack, signed in. */
  async sdk(): Promise<Sdk> {
    const stackUrl = this.#stackUrl()
    if (stackUrl === null) throw new Error('no_workplace')
    if (this.#sdk?.platformURL !== stackUrl) {
      this.#sdk = createSdk({ platformURL: stackUrl })
      this.#login = null
    }
    const sdk = this.#sdk
    if (sdk.status !== 'ready') {
      const idToken = this.#sso.getIdToken()
      if (!idToken) throw new Error('not_signed_in')
      // Two adapters asking at once share one exchange
      const login = this.#login ?? sdk.login(idToken)
      this.#login = login
      try {
        await login
      } finally {
        if (this.#login === login) this.#login = null
      }
    }
    return sdk
  }
}

/** The intents of cozy-interapp, created by the stack with its token. */
export function intentsOf(sdk: Sdk): Intents {
  return new Intents({
    fetch: (method, path, body) =>
      sdk.fetchJSON(`/${path.replace(/^\/+/, '')}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body)
      })
  })
}

/**
 * The service of an intent posts to the window its frame is in: the overlay
 * of Twake Space when its dialog shows there (D158). cozy-interapp listens on
 * the window of the app only: the messages of the frames in `container`, the
 * intent's own, are passed on to it, until the function returned is called.
 */
export function relayIntentMessages(container: HTMLElement): () => void {
  const host = container.ownerDocument.defaultView
  if (host === null || host === window) return () => undefined
  const relay = (event: MessageEvent<unknown>): void => {
    const isFromIntent = Array.from(container.querySelectorAll('iframe')).some(
      frame => frame.contentWindow === event.source
    )
    if (!isFromIntent) return
    window.dispatchEvent(
      new MessageEvent('message', {
        data: event.data,
        origin: event.origin,
        source: event.source
      })
    )
  }
  host.addEventListener('message', relay)
  return () => {
    host.removeEventListener('message', relay)
  }
}

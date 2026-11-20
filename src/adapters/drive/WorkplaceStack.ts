import { createSdk, type Sdk } from '@linagora/twake-sdk'
import Intents, { type StartedIntent } from 'cozy-interapp'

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

/** What the service of an intent shown in Chat says while it shows. */
export interface ShownIntentEvents {
  /** It draws its own close button: the dialog hides its own. */
  onHideCross: () => void
  /** It shows (`readyToUse`): no time limit from then on. */
  onReady?: () => void
  /** It asks for the close button of the dialog back (the picker of Drive). */
  onShowCross?: () => void
  /** The client of the stack is signed in: the intent is asked next. */
  onSdk?: () => void
}

/** The message of the rejection of a start that did not show in time. */
export const NOT_READY = 'not_ready'

interface Deadline {
  /** Rejects with `not_ready` once the time is up. */
  expired: Promise<never>
  clear: () => void
}

function deadline(ms: number): Deadline {
  let timer: ReturnType<typeof setTimeout> | undefined
  const expired = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(NOT_READY))
    }, ms)
  })
  return {
    expired,
    clear: () => {
      clearTimeout(timer)
    }
  }
}

/**
 * One intent of the stack of the workplace at a time (CREATE `doctype`),
 * shown with cozy-interapp in a dialog of Chat: the composer of Twake Mail
 * (D65), the form of Twake Calendar (D672), or the picker of Twake Drive
 * (PICK `io.cozy.files`, D36). The stack sends it to the app
 * that serves it, with the token the ID token of the Twake SSO is exchanged
 * for.
 *
 * How it works: each start, and each stop, begins a new run, so a stopped
 * one gives up. A start settles with what the service gives back, null once
 * stopped, and rejects when the service fails or does not show in
 * `readyTimeoutMs`; the frame is removed then, even when cozy-interapp
 * makes it later.
 */
export class ShownIntent {
  readonly #stack: WorkplaceStack
  readonly #doctype: string
  readonly #readyTimeoutMs: number
  readonly #verb: 'CREATE' | 'PICK' | 'OPEN'
  #started: StartedIntent | null = null
  #run = 0
  /** Settles the intent shown with null */
  #cancel: (() => void) | null = null

  constructor(
    stack: WorkplaceStack,
    doctype: string,
    readyTimeoutMs: number,
    verb: 'CREATE' | 'PICK' | 'OPEN' = 'CREATE'
  ) {
    this.#stack = stack
    this.#doctype = doctype
    this.#readyTimeoutMs = readyTimeoutMs
    this.#verb = verb
  }

  isSignedIn(): boolean {
    return this.#stack.isSignedIn()
  }

  async start(
    container: HTMLElement,
    data: Record<string, unknown>,
    events: ShownIntentEvents,
    permissions?: string[]
  ): Promise<unknown> {
    this.#run += 1
    const run = this.#run
    // Counted from the click: a stack that never answers the exchange is given up too
    const limit = deadline(this.#readyTimeoutMs)
    const sdk = await this.#sdkWithin(limit, events, run)
    if (sdk === null) return null
    const cancelled = new Promise<null>(resolve => {
      this.#cancel = () => {
        resolve(null)
      }
    })
    let isAbandoned = false
    const creation = intentsOf(sdk).create(
      this.#verb,
      this.#doctype,
      data,
      ...(permissions ? [permissions] : [])
    )
    const started = creation.start(container, {
      onHideCross: events.onHideCross,
      onShowCross: events.onShowCross,
      onReadyToUse: () => {
        limit.clear()
        events.onReady?.()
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
      // eslint-disable-next-line no-restricted-syntax -- expected: the failure of the intent rejects `started`, handled below
      .catch(() => null)
    this.#started = started
    try {
      return await Promise.race([started, limit.expired, cancelled])
    } catch (error: unknown) {
      isAbandoned = true
      started.stop()
      throw error
    } finally {
      limit.clear()
      if (this.#started === started) {
        this.#started = null
        this.#cancel = null
      }
    }
  }

  /** The client of the stack within the limit; null once stopped meanwhile. */
  async #sdkWithin(
    limit: Deadline,
    events: ShownIntentEvents,
    run: number
  ): Promise<Sdk | null> {
    try {
      const sdk = await Promise.race([this.#stack.sdk(), limit.expired])
      events.onSdk?.()
      // Stopped during the sign-in: no frame
      if (run === this.#run) return sdk
    } catch (error: unknown) {
      limit.clear()
      throw error
    }
    limit.clear()
    return null
  }

  stop(): void {
    this.#run += 1
    this.#started?.stop()
    this.#started = null
    this.#cancel?.()
    this.#cancel = null
  }
}

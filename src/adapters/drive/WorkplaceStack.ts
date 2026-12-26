import { createSdk, type Sdk } from '@linagora/twake-sdk'
import Intents, { type StartedIntent } from 'cozy-interapp'

import { type IntentFetch } from '@/application/ports/IntentFetch'
import { expected } from '@/domain/expected'

import { exchangeRenewing } from './tokenExchange'

export interface DriveSso {
  getIdToken: () => string | null
  getEmail: () => string | null
  getWorkplaceFqdn: () => string | null
  startLoginSilently: () => Promise<void>
}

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

export class WorkplaceStack {
  readonly #template: string
  readonly #sso: DriveSso
  readonly #fallbackLocalpart: string
  readonly #startLogin: () => Promise<void>
  #sdk: Sdk | null = null
  #login: Promise<void> | null = null
  #refused = { token: null as string | null }

  constructor(
    template: string,
    sso: DriveSso,
    fallbackLocalpart: string,
    startLogin: () => Promise<void> = () => sso.startLoginSilently()
  ) {
    this.#template = template
    this.#sso = sso
    this.#fallbackLocalpart = fallbackLocalpart
    this.#startLogin = startLogin
  }

  isSignedIn(): boolean {
    return this.#sdk?.status === 'ready' || this.#sso.getIdToken() !== null
  }

  async signIn(): Promise<void> {
    await this.#startLogin()
    await this.sdk()
  }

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

  host(): string | null {
    const url = this.#stackUrl()
    try {
      return url === null ? null : new URL(url).host
    } catch {
      return null
    }
  }

  async sdk(): Promise<Sdk> {
    const stackUrl = this.#stackUrl()
    if (stackUrl === null) throw new Error('no_workplace')
    if (this.#sdk?.platformURL !== stackUrl) {
      this.#sdk = createSdk({ platformURL: stackUrl })
      this.#login = null
    }
    const sdk = this.#sdk
    if (sdk.status !== 'ready') {
      const login =
        this.#login ?? exchangeRenewing(sdk, this.#sso, this.#refused)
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

export function fetchOf(sdk: Sdk): IntentFetch {
  return (method, path, body) =>
    sdk.fetchJSON(`/${path.replace(/^\/+/, '')}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body)
    })
}

function withSessionCode(answer: unknown, code: string): unknown {
  const services = (
    answer as { data?: { attributes?: { services?: { href: string }[] } } }
  ).data?.attributes?.services
  for (const service of services ?? []) {
    const url = new URL(service.href)
    url.searchParams.set('session_code', code)
    service.href = url.href
  }
  return answer
}

export function intentsOf(sdk: Sdk): Intents {
  const fetch = fetchOf(sdk)
  return new Intents({
    fetch: async (method, path, body) => {
      const answer = await fetch(method, path, body)
      if (method !== 'POST' || path.replace(/^\/+/, '') !== 'intents') {
        return answer
      }
      const minted = (await sdk
        .fetchJSON('/auth/session_code', { method: 'POST' })
        .catch(expected('no code: the frame opens as before', null))) as {
        session_code?: unknown
      } | null
      return typeof minted?.session_code === 'string'
        ? withSessionCode(answer, minted.session_code)
        : answer
    }
  })
}

export interface ShownIntentEvents {
  onHideCross: () => void
  onReady?: () => void
  onShowCross?: () => void
  onSdk?: () => void
  onResult?: (result: unknown) => void
}

export const NOT_READY = 'not_ready'

interface Deadline {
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

export class ShownIntent {
  readonly #stack: WorkplaceStack
  readonly #doctype: string
  readonly #readyTimeoutMs: number
  readonly #verb: 'CREATE' | 'PICK' | 'OPEN'
  #started: StartedIntent | null = null
  #run = 0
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
      onResult: events.onResult,
      onReadyToUse: () => {
        limit.clear()
        events.onReady?.()
      }
    })
    creation
      .then(() => {
        if (isAbandoned || run !== this.#run) started.stop()
        return null
      })
      .catch(
        expected(
          'the failure of the intent rejects `started`, handled below',
          null
        )
      )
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

  async #sdkWithin(
    limit: Deadline,
    events: ShownIntentEvents,
    run: number
  ): Promise<Sdk | null> {
    try {
      const sdk = await Promise.race([this.#stack.sdk(), limit.expired])
      events.onSdk?.()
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

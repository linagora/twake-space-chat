import { createSdk, type Sdk } from '@linagora/twake-sdk'
import Intents, { type StartedCozyIntent } from 'cozy-interapp'

import {
  type DrivePickOptions,
  type DrivePicker
} from '@/application/ports/DrivePicker'

/** One file the picker of Drive gives back (twake-drive file-picker-intent). */
interface FilePickerEntry {
  name: string
  mimeType: string | null
  downloadLink?: string
}

/** What Drive needs of the Twake SSO session. */
export interface DriveSso {
  getIdToken: () => string | null
  getEmail: () => string | null
  getWorkplaceFqdn: () => string | null
  startLogin: () => Promise<void>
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
 * The picker of Twake Drive, a Cozy intent (PICK io.cozy.files) shown with
 * cozy-interapp (D36). Drive takes the ID token of the Twake SSO in exchange
 * for its own token, as Twake Calendar does; the picked files come back as
 * temporary download links (5 minutes), downloaded here at once.
 */
export class TwakeDrivePicker implements DrivePicker {
  readonly #template: string
  readonly #sso: DriveSso
  readonly #fallbackLocalpart: string
  #started: StartedCozyIntent | null = null
  #sdk: Sdk | null = null

  constructor(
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

  signIn(): Promise<void> {
    return this.#sso.startLogin()
  }

  async pick(
    container: HTMLElement,
    options: DrivePickOptions
  ): Promise<readonly File[] | null> {
    const idToken = this.#sso.getIdToken()
    if (!idToken) throw new Error('not_signed_in')
    const workplaceFqdn = this.#sso.getWorkplaceFqdn()
    if (this.#template.includes('{workplaceFqdn') && !workplaceFqdn) {
      throw new Error('no_workplace')
    }
    const driveUrl = driveUrlOf(this.#template, {
      email: this.#sso.getEmail() ?? `${this.#fallbackLocalpart}@`,
      workplaceFqdn
    })
    // The token of the stack, refreshed on a 401, kept for the page
    if (this.#sdk?.platformURL !== driveUrl) {
      this.#sdk = createSdk({ platformURL: driveUrl })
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
    const intent = intents.create(
      'PICK',
      'io.cozy.files',
      {
        theme: { type: options.theme },
        multiple: true,
        // Attached files only: a public link of Drive is not what is asked
        sharingLink: null,
        downloadLink: {
          label: options.attachLabel,
          allowFolder: false,
          maxFileSize: options.maxFileSize
        }
      },
      ['GET']
    )
    const started = intent.start(container)
    this.#started = started
    const result = await started
    this.#started = null
    if (!Array.isArray(result)) return null
    const entries = result as FilePickerEntry[]
    return Promise.all(
      entries.map(async entry => {
        if (!entry.downloadLink) throw new Error('no_download_link')
        const response = await fetch(entry.downloadLink)
        if (!response.ok) throw new Error(`download_${String(response.status)}`)
        return new File([await response.blob()], entry.name, {
          type: entry.mimeType ?? 'application/octet-stream'
        })
      })
    )
  }

  stop(): void {
    this.#started?.stop()
    this.#started = null
  }
}

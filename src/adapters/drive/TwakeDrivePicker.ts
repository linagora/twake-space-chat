import { type StartedCozyIntent } from 'cozy-interapp'

import {
  type DrivePickOptions,
  type DrivePicker
} from '@/application/ports/DrivePicker'

import {
  intentsOf,
  relayIntentMessages,
  type WorkplaceStack
} from './WorkplaceStack'

/** One file the picker of Drive gives back (twake-drive file-picker-intent). */
interface FilePickerEntry {
  name: string
  mimeType: string | null
  downloadLink?: string
}

/**
 * The picker of Twake Drive, a Cozy intent (PICK io.cozy.files) shown with
 * cozy-interapp (D36). Drive takes the ID token of the Twake SSO in exchange
 * for its own token, as Twake Calendar does; the picked files come back as
 * temporary download links (5 minutes), downloaded here at once.
 */
export class TwakeDrivePicker implements DrivePicker {
  readonly #stack: WorkplaceStack
  #started: StartedCozyIntent | null = null
  #unrelay: (() => void) | null = null
  /** Each pick, and each stop, starts a new run: a stopped one gives up */
  #run = 0

  constructor(stack: WorkplaceStack) {
    this.#stack = stack
  }

  isSignedIn(): boolean {
    return this.#stack.isSignedIn()
  }

  signIn(): Promise<void> {
    return this.#stack.signIn()
  }

  async pick(
    container: HTMLElement,
    options: DrivePickOptions
  ): Promise<readonly File[] | null> {
    this.#run += 1
    const run = this.#run
    const sdk = await this.#stack.sdk()
    // Stopped during the sign-in: no frame, no relay left behind
    if (run !== this.#run) return null
    const intent = intentsOf(sdk).create(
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
    // cozy-interapp sizes `container` as the picker asks (`resize`)
    const started = intent.start(container, {
      onReadyToUse: options.onReady,
      onShowCross: () => {
        options.onCloseButton(true)
      },
      onHideCross: () => {
        options.onCloseButton(false)
      }
    })
    this.#started = started
    const unrelay = relayIntentMessages(container)
    this.#unrelay = unrelay
    let result: unknown
    try {
      result = await started
    } finally {
      unrelay()
      if (this.#started === started) {
        this.#started = null
        this.#unrelay = null
      }
    }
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
    this.#run += 1
    this.#unrelay?.()
    this.#unrelay = null
    this.#started?.stop()
    this.#started = null
  }
}

import {
  DrivePickError,
  type DrivePickStage,
  type DrivePick,
  type DrivePickOptions,
  type DrivePicker
} from '@/application/ports/DrivePicker'

import { NOT_READY, ShownIntent, type WorkplaceStack } from './WorkplaceStack'
import { TokenExchangeError } from './tokenExchange'

/** One file the picker of Drive gives back (twake-drive file-picker-intent). */
interface FilePickerEntry {
  name: string
  mimeType: string | null
  downloadLink?: string
  sharingLink?: string
}

/**
 * A Cozy shortcut (`class: "shortcut"`, a `.url` file), as Drive's picker
 * offers a shared drive (linagora/twake-drive#4297): its bytes are a link,
 * never a file to send (#245).
 */
export function isShortcut(entry: FilePickerEntry): boolean {
  return (
    entry.mimeType === 'application/internet-shortcut' ||
    entry.name.toLowerCase().endsWith('.url')
  )
}

/** What `WorkplaceStack.sdk` says when it cannot even try the exchange. */
const NO_CLIENT = new Set(['no_workplace', 'not_signed_in'])

/**
 * How long Drive may take to show, from the click: twice the 30 s of Mail and
 * Calendar, as its picker loads slowly on a weak link (TWAKE-CHAT-2P).
 */
const PICK_READY_TIMEOUT_MS = 60_000

/** The stage a failure belongs to; null once Drive shows (its own failure). */
function stageOf(
  error: unknown,
  phase: 'sdk' | 'intent' | 'ready'
): DrivePickStage | null {
  if (error instanceof Error && error.message === NOT_READY) {
    return 'intent-timeout'
  }
  if (phase === 'ready') return null
  if (phase === 'intent') return 'intent-create'
  return error instanceof Error && NO_CLIENT.has(error.message)
    ? 'sdk'
    : 'token'
}

/** What the picker gave back, as the port says it (links, or files downloaded). */
async function toDrivePick(entries: FilePickerEntry[]): Promise<DrivePick> {
  // Every entry comes from the one action the user pressed
  if (entries.some(entry => entry.sharingLink)) {
    return {
      kind: 'links',
      links: entries.map(entry => {
        if (!entry.sharingLink) throw new Error('no_sharing_link')
        return { name: entry.name, url: entry.sharingLink }
      })
    }
  }
  const attachable = entries.filter(entry => !isShortcut(entry))
  const files = await Promise.all(
    attachable.map(async entry => {
      if (!entry.downloadLink) throw new Error('no_download_link')
      const response = await fetch(entry.downloadLink)
      if (!response.ok) throw new Error(`download_${String(response.status)}`)
      return new File([await response.blob()], entry.name, {
        type: entry.mimeType ?? 'application/octet-stream'
      })
    })
  )
  return {
    kind: 'files',
    files,
    shortcuts: entries.length - attachable.length
  }
}

/**
 * The picker of Twake Drive, a Cozy intent (PICK io.cozy.files) shown with
 * cozy-interapp (D36). Drive takes the ID token of the Twake SSO in exchange
 * for its own token, as Twake Calendar does; the picked files come back as
 * temporary download links (5 minutes), downloaded here at once, or as
 * public sharing links, as the user chooses in Drive (D200).
 */
export class TwakeDrivePicker implements DrivePicker {
  readonly #stack: WorkplaceStack
  readonly #intent: ShownIntent

  constructor(stack: WorkplaceStack) {
    this.#stack = stack
    this.#intent = new ShownIntent(
      stack,
      'io.cozy.files',
      PICK_READY_TIMEOUT_MS,
      'PICK'
    )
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
  ): Promise<DrivePick | null> {
    // Where a failure happened: `sdk` until the stack is signed in, then
    // `intent` until Drive shows, after which a failure is the picker's own
    let phase: 'sdk' | 'intent' | 'ready' = 'sdk'
    let result: unknown
    try {
      // cozy-interapp sizes `container` as the picker asks (`resize`)
      result = await this.#intent.start(
        container,
        {
          theme: { type: options.theme },
          multiple: true,
          // Two buttons in Drive: a public link, or the files attached (D200)
          sharingLink: { label: options.linkLabel },
          downloadLink: {
            label: options.attachLabel,
            allowFolder: false,
            maxFileSize: options.maxFileSize
          }
        },
        {
          onSdk: () => {
            phase = 'intent'
          },
          onReady: () => {
            phase = 'ready'
            options.onReady()
          },
          onShowCross: () => {
            options.onCloseButton(true)
          },
          onHideCross: () => {
            options.onCloseButton(false)
          }
        },
        ['GET']
      )
    } catch (error: unknown) {
      const stage = stageOf(error, phase)
      if (stage === null) throw error
      // Only the reasons of `sdk` and the status of the exchange
      // (`TokenExchangeError`) are ours to say; any other may echo a token
      const says =
        stage === 'sdk' ||
        (stage === 'token' && error instanceof TokenExchangeError)
      throw new DrivePickError(
        stage,
        says && error instanceof Error ? error.message : undefined
      )
    }
    return Array.isArray(result)
      ? toDrivePick(result as FilePickerEntry[])
      : null
  }

  stop(): void {
    this.#intent.stop()
  }
}

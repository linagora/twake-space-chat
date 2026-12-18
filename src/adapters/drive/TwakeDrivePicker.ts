import {
  DrivePickError,
  type DrivePickStage,
  type DrivePick,
  type DrivePickOptions,
  type DrivePicker
} from '@/application/ports/DrivePicker'

import { NOT_READY, ShownIntent, type WorkplaceStack } from './WorkplaceStack'
import { TokenExchangeError } from './tokenExchange'

interface FilePickerEntry {
  name: string
  mimeType: string | null
  downloadLink?: string
  sharingLink?: string
}

export function isShortcut(entry: FilePickerEntry): boolean {
  return (
    entry.mimeType === 'application/internet-shortcut' ||
    entry.name.toLowerCase().endsWith('.url')
  )
}

const NO_CLIENT = new Set(['no_workplace', 'not_signed_in'])

const PICK_READY_TIMEOUT_MS = 60_000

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

async function toDrivePick(entries: FilePickerEntry[]): Promise<DrivePick> {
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
    let phase: 'sdk' | 'intent' | 'ready' = 'sdk'
    let result: unknown
    try {
      result = await this.#intent.start(
        container,
        {
          theme: { type: options.theme },
          multiple: true,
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

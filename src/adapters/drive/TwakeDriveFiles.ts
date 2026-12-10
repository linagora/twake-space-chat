import { type DriveFiles } from '@/application/ports/DriveFiles'

import { intentsOf, type WorkplaceStack } from './WorkplaceStack'

/** The folder Chat of Downloads, which Drive makes when absent. */
const FOLDER = 'io.cozy.apps/chat'

/** A file stored by Drive, as its `done` gives it. */
interface StoredFile {
  _id?: string
  id?: string
  name?: string
  path?: string
  attributes?: { name?: string }
}

/**
 * How long a save may take: a frame Drive never answers in (no UPLOAD, a
 * frame refused) fails instead of waiting forever, as Twake Mail's 120 s.
 * ponytail: one limit for the whole upload; follow `progress` if large files
 * need more.
 */
const SAVE_TIMEOUT_MS = 120_000

/**
 * Saves files in the folder Chat of Downloads of the Drive of the workplace,
 * through its UPLOAD intent (local files shape, the type as given): never the
 * files API of the stack (twake-drive `docs/upload-intent.md`).
 */
export class TwakeDriveFiles implements DriveFiles {
  readonly #stack: WorkplaceStack

  constructor(stack: WorkplaceStack) {
    this.#stack = stack
  }

  isSignedIn(): boolean {
    return this.#stack.isSignedIn()
  }

  signIn(): Promise<void> {
    return this.#stack.signIn()
  }

  async saveFile(file: {
    name: string
    mimeType: string
    data: ArrayBuffer
  }): Promise<{ id: string; name: string }> {
    const sdk = await this.#stack.sdk()
    const container = document.createElement('div')
    container.hidden = true
    document.body.appendChild(container)
    // The File cannot go through the JSON of the stack: cozy-interapp hands
    // it to the service at the handshake, as Twake Mail does
    const started = intentsOf(sdk)
      .create('UPLOAD', 'io.cozy.files', {
        folderId: FOLDER,
        files: [new File([file.data], file.name, { type: file.mimeType })]
      })
      .start(container)
    let timer: ReturnType<typeof setTimeout> | undefined
    const timedOut = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(new Error('drive_timeout'))
      }, SAVE_TIMEOUT_MS)
    })
    try {
      const [stored] = (await Promise.race([started, timedOut])) as StoredFile[]
      return {
        id: stored?._id ?? stored?.id ?? '',
        name: stored?.attributes?.name ?? stored?.name ?? file.name
      }
    } finally {
      clearTimeout(timer)
      started.stop()
      container.remove()
    }
  }

  async organizeFile(
    fileId: string,
    confirmLabel: string
  ): Promise<{ name: string; path: string } | null> {
    const sdk = await this.#stack.sdk()
    // The picker of Drive shows over the whole page, as the one of PICK
    const container = document.createElement('div')
    container.style.cssText =
      'position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,0.4)'
    document.body.appendChild(container)
    const started = intentsOf(sdk)
      .create('MOVE', 'io.cozy.files', { fileIds: [fileId], confirmLabel })
      .start(container)
    try {
      // The picker owns the cancellation: no timeout, the user takes their time
      const moved = (await started) as StoredFile[] | null
      const [file] = moved ?? []
      return file ? { name: file.name ?? '', path: file.path ?? '' } : null
    } finally {
      started.stop()
      container.remove()
    }
  }
}

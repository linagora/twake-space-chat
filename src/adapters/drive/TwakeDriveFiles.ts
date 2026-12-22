import { READY_TIMEOUT_MS } from '@/adapters/mail/TwakeMailComposer'
import { type DriveFiles } from '@/application/ports/DriveFiles'

import { intentsOf, ShownIntent, type WorkplaceStack } from './WorkplaceStack'

const FOLDER = 'io.cozy.apps/chat'

const REFERENCE_TYPE = 'io.cozy.chat.attachments'

const REFUSED = 'Unsupported reference'
const EVENT_ID = /^\$[A-Za-z0-9_-]+$/
const isEventId = (id: string): boolean => id.length <= 256 && EVENT_ID.test(id)

const referencesOf = (eventId?: string): { type: string; id: string }[] =>
  eventId && isEventId(eventId) ? [{ type: REFERENCE_TYPE, id: eventId }] : []

const LOOKUP_CHUNK = 100

interface StoredFile {
  id?: string
  _id?: string
  name?: string
  path?: string
  attributes?: { name?: string }
}

const SAVE_TIMEOUT_MS = 120_000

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
    reference?: string
  }): Promise<{ name: string; fileId: string | null }> {
    const upload = (
      references: { type: string; id: string }[]
    ): Promise<StoredFile[]> =>
      this.#hidden('UPLOAD', {
        folderId: FOLDER,
        files: [new File([file.data], file.name, { type: file.mimeType })],
        ...(references.length ? { references } : {})
      }) as Promise<StoredFile[]>
    const references = referencesOf(file.reference)
    const [stored] = await upload(references).catch((error: unknown) => {
      if (!references.length || (error as Error).message !== REFUSED)
        throw error
      return upload([])
    })
    return {
      name: stored?.attributes?.name ?? stored?.name ?? file.name,
      fileId: stored?.id ?? stored?._id ?? null
    }
  }

  async lookupFiles(
    eventIds: readonly string[]
  ): Promise<ReadonlyMap<string, string>> {
    const ids = [...new Set(eventIds.filter(isEventId))]
    const chunks: string[][] = []
    for (let i = 0; i < ids.length; i += LOOKUP_CHUNK)
      chunks.push(ids.slice(i, i + LOOKUP_CHUNK))
    const answers = await Promise.all(chunks.map(chunk => this.#lookup(chunk)))
    return new Map(answers.flat())
  }

  async #lookup(ids: string[]): Promise<[string, string][]> {
    const { files } = (await this.#hidden('LOOKUP', {
      references: ids.map(id => ({ type: REFERENCE_TYPE, id }))
    })) as { files?: Record<string, { fileId?: string } | null> }
    return Object.entries(files ?? {}).flatMap(([id, file]) =>
      file?.fileId ? [[id, file.fileId] as [string, string]] : []
    )
  }

  async openFile(
    container: HTMLElement,
    fileId: string,
    events: { onReady: () => void }
  ): Promise<void> {
    await new ShownIntent(
      this.#stack,
      'io.cozy.files',
      READY_TIMEOUT_MS,
      'OPEN'
    ).start(
      container,
      { id: fileId },
      { onHideCross: () => undefined, onReady: events.onReady }
    )
  }

  async #hidden(
    action: string,
    data: Record<string, unknown>
  ): Promise<unknown> {
    const sdk = await this.#stack.sdk()
    const container = document.createElement('div')
    container.hidden = true
    document.body.appendChild(container)
    const started = intentsOf(sdk)
      .create(action, 'io.cozy.files', data)
      .start(container)
    let timer: ReturnType<typeof setTimeout> | undefined
    const timedOut = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(new Error('drive_timeout'))
      }, SAVE_TIMEOUT_MS)
    })
    try {
      return await Promise.race([started, timedOut])
    } finally {
      clearTimeout(timer)
      started.stop()
      container.remove()
    }
  }

  async organizeFile(
    container: HTMLElement,
    fileId: string,
    confirmLabel: string
  ): Promise<{ name: string; path: string } | null> {
    const sdk = await this.#stack.sdk()
    const started = intentsOf(sdk)
      .create('MOVE', 'io.cozy.files', { fileIds: [fileId], confirmLabel })
      .start(container)
    let stopped = false
    const stop = (): void => {
      if (stopped) return
      stopped = true
      started.stop()
    }
    let observer: MutationObserver | undefined
    const closed = new Promise<null>(resolve => {
      observer = new MutationObserver(() => {
        if (container.isConnected) return
        stop()
        resolve(null)
      })
      observer.observe(document, { childList: true, subtree: true })
    })
    try {
      const moved = (await Promise.race([started, closed])) as
        StoredFile[] | null
      const [file] = moved ?? []
      return file ? { name: file.name ?? '', path: file.path ?? '' } : null
    } finally {
      observer?.disconnect()
      stop()
    }
  }
}

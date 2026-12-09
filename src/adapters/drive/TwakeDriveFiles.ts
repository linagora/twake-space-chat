import { type DriveFiles } from '@/application/ports/DriveFiles'
import { blobSafeMimeType } from '@/domain/attachment'

import { type WorkplaceStack } from './WorkplaceStack'

const FOLDER = 'Twake Chat'
const MAX_COPIES = 10

/** The name of the nth copy: « name (2).ext ». */
export function numberedName(name: string, n: number): string {
  if (n === 1) return name
  const dot = name.lastIndexOf('.')
  const at = dot > 0 ? dot : name.length
  return `${name.slice(0, at)} (${String(n)})${name.slice(at)}`
}

/** Saves files in `/Twake Chat` of the Drive of the workplace (cozy-stack files API). */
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
  }): Promise<string> {
    const sdk = await this.#stack.sdk()
    const send: Send = (path, init) => sdk.fetch(path, init)
    const dirId = await folderId(send)
    for (let n = 1; n <= MAX_COPIES; n++) {
      const name = numberedName(file.name, n)
      const response = await send(
        `/files/${dirId}?Type=file&Name=${encodeURIComponent(name)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': blobSafeMimeType(file.mimeType) },
          body: file.data
        }
      )
      if (response.ok) return name
      if (response.status !== 409)
        throw new Error(`drive_${String(response.status)}`)
    }
    throw new Error('drive_name_taken')
  }
}

type Send = (path: string, init?: RequestInit) => Promise<Response>

async function idOf(response: Response): Promise<string> {
  if (!response.ok) throw new Error(`drive_${String(response.status)}`)
  const body = (await response.json()) as { data: { id: string } }
  return body.data.id
}

/** The id of the folder, created when absent. */
async function folderId(send: Send): Promise<string> {
  const found = await send(
    `/files/metadata?Path=${encodeURIComponent(`/${FOLDER}`)}`
  )
  if (found.status !== 404) return idOf(found)
  return idOf(
    await send(
      `/files/io.cozy.files.root-dir?Type=directory&Name=${encodeURIComponent(FOLDER)}`,
      { method: 'POST' }
    )
  )
}

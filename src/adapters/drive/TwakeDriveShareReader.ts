import {
  type DriveShareReader,
  type DriveShareRef,
  type DriveShareSummary
} from '@/application/ports/DriveShareReader'
import { expected } from '@/domain/expected'

type Fields = Record<string, unknown>

const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null
const textOrNull = (value: unknown): string | null =>
  typeof value === 'string' ? value : null

/** `data.attributes` of a JSON:API answer, read as untrusted. */
const attributesOf = (body: unknown): Fields | null => {
  const data = isFields(body) ? body.data : null
  const attributes = isFields(data) ? data.attributes : null
  return isFields(attributes) ? attributes : null
}

/** The first file the permissions of the sharecode name. */
function fileIdOf(permissions: unknown): string | null {
  if (!isFields(permissions)) return null
  for (const permission of Object.values(permissions)) {
    if (!isFields(permission) || permission.type !== 'io.cozy.files') continue
    const values: unknown = permission.values
    return Array.isArray(values) ? textOrNull((values as unknown[])[0]) : null
  }
  return null
}

const sizeOf = (size: unknown): number | null => {
  const bytes = typeof size === 'string' ? Number(size) : NaN
  return Number.isFinite(bytes) ? bytes : null
}

/** Twake Drive, read with the sharecode alone (`/permissions/self`, `/files/<id>`). */
export class TwakeDriveShareReader implements DriveShareReader {
  readonly #fetch: typeof fetch

  constructor(fetchFn: typeof fetch = globalThis.fetch.bind(globalThis)) {
    this.#fetch = fetchFn
  }

  async #get(
    { stackUrl, sharecode }: DriveShareRef,
    path: string
  ): Promise<Fields | null> {
    const response = await this.#fetch(`${stackUrl}${path}`, {
      headers: {
        Authorization: `Bearer ${sharecode}`,
        Accept: 'application/vnd.api+json'
      }
    })
    if (!response.ok) return null
    return attributesOf(await response.json())
  }

  readShare(ref: DriveShareRef): Promise<DriveShareSummary | null> {
    return this.#read(ref).catch(
      expected('Drive down or share gone: the card is simply not shown', null)
    )
  }

  async #read(ref: DriveShareRef): Promise<DriveShareSummary | null> {
    const id = fileIdOf(
      (await this.#get(ref, '/permissions/self'))?.permissions
    )
    const file = id
      ? await this.#get(ref, `/files/${encodeURIComponent(id)}`)
      : null
    const name = textOrNull(file?.name)
    if (!file || name === null) return null
    const isFolder = file.type === 'directory'
    return {
      name,
      isFolder,
      mime: textOrNull(file.mime),
      size: isFolder ? null : sizeOf(file.size)
    }
  }
}

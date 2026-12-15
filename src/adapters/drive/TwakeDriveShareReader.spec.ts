// The adapter of the card of a Drive share: the stack of the workplace asked
// from the reader's own browser with the sharecode alone as Bearer (no SSO,
// no user token, never the homeserver):
// 1. `GET {stack}/permissions/self` -> `{ data: { attributes: { permissions:
//    { <name>: { type: 'io.cozy.files', values: [fileId] } } } } }`;
// 2. `GET {stack}/files/{fileId}` -> `{ data: { attributes: { type: 'file' |
//    'directory', name, size (a string), mime } } }`.
// Both with `Accept: application/vnd.api+json`. Any failure is null.
import { describeDriveShareReaderContract } from '@/application/ports/contracts/DriveShareReader.contract'

import { TwakeDriveShareReader } from './TwakeDriveShareReader'

const STACK = 'https://alice.twake.test'
const LINK = { stackUrl: STACK, sharecode: 'FILE' }

type Json = Record<string, unknown>
interface Call {
  url: string
  init: RequestInit | undefined
}

const reply = (status: number, body?: unknown): Response =>
  new Response(body === undefined ? null : JSON.stringify(body), { status })

const permissions = (permissions: Json): Json => ({
  data: { attributes: { permissions } }
})
const files = (id: string): Json => ({
  files: { type: 'io.cozy.files', values: [id] }
})
const attributes = (over: Json = {}): Json => ({
  data: {
    attributes: {
      type: 'file',
      name: 'report.zip',
      size: '5903137',
      mime: 'application/x-zip-compressed',
      class: 'application',
      ...over
    }
  }
})

/** A Drive stack: the shares it knows, by sharecode, and the tree of files. */
function stackPlayed(): { fetch: typeof fetch; calls: Call[] } {
  const calls: Call[] = []
  const shares: Record<string, { id: string; attributes: Json }> = {
    FILE: { id: 'f-1', attributes: attributes() },
    DIR: {
      id: 'd-1',
      attributes: attributes({
        type: 'directory',
        name: 'Photos',
        size: undefined,
        mime: undefined
      })
    }
  }
  const played = (
    input: string | URL | Request,
    init?: RequestInit
  ): Response => {
    const url = input instanceof Request ? input.url : input.toString()
    const token = new Headers(init?.headers)
      .get('authorization')
      ?.replace('Bearer ', '')
    const share = token ? shares[token] : undefined
    if (!url.startsWith(STACK) || !share) return reply(401, {})
    if (url === `${STACK}/permissions/self`)
      return reply(200, permissions(files(share.id)))
    if (url === `${STACK}/files/${share.id}`)
      return reply(200, share.attributes)
    return reply(404, {})
  }
  return {
    calls,
    fetch: (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: urlOf(input), init })
      return Promise.resolve(played(input, init))
    }
  }
}

const urlOf = (input: string | URL | Request): string =>
  input instanceof Request ? input.url : String(input)

const readerWith = (
  answer: (call: Call) => Response | Promise<Response>
): { reader: TwakeDriveShareReader; calls: Call[] } => {
  const calls: Call[] = []
  const reader = new TwakeDriveShareReader(
    (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
      const call = { url: urlOf(input), init }
      calls.push(call)
      return Promise.resolve(answer(call))
    }
  )
  return { reader, calls }
}

describeDriveShareReaderContract(() => {
  const { fetch } = stackPlayed()
  return Promise.resolve({
    port: new TwakeDriveShareReader(fetch),
    file: {
      link: LINK,
      summary: {
        name: 'report.zip',
        isFolder: false,
        mime: 'application/x-zip-compressed',
        size: 5903137
      }
    },
    folder: {
      link: { stackUrl: STACK, sharecode: 'DIR' },
      summary: { name: 'Photos', isFolder: true, mime: null, size: null }
    },
    unknown: { stackUrl: STACK, sharecode: 'NOPE' }
  })
})

describe('TwakeDriveShareReader', () => {
  it('asks the permissions of the sharecode, then the file they name, with the sharecode alone', async () => {
    const { fetch, calls } = stackPlayed()

    await new TwakeDriveShareReader(fetch).readShare(LINK)

    expect(calls.map(({ url }) => url)).toEqual([
      `${STACK}/permissions/self`,
      `${STACK}/files/f-1`
    ])
    for (const { init } of calls) {
      const headers = new Headers(init?.headers)
      expect(headers.get('authorization')).toBe('Bearer FILE')
      expect(headers.get('accept')).toBe('application/vnd.api+json')
    }
  })

  it('takes the first permission on files, whatever its name', async () => {
    const { reader } = readerWith(({ url }) =>
      url.endsWith('/permissions/self')
        ? reply(
            200,
            permissions({
              other: { type: 'io.cozy.contacts', values: ['c-1'] },
              whatever: { type: 'io.cozy.files', values: ['f-9', 'f-10'] }
            })
          )
        : url.endsWith('/files/f-9')
          ? reply(200, attributes({ name: 'nine.txt' }))
          : reply(404)
    )

    expect((await reader.readShare(LINK))?.name).toBe('nine.txt')
  })

  it('reads the size, given as a string, as a number', async () => {
    const { fetch } = stackPlayed()

    expect((await new TwakeDriveShareReader(fetch).readShare(LINK))?.size).toBe(
      5903137
    )
  })

  it('says a size it cannot read is unknown', async () => {
    const { reader } = readerWith(({ url }) =>
      url.endsWith('/permissions/self')
        ? reply(200, permissions(files('f-1')))
        : reply(200, attributes({ size: 'lots' }))
    )

    expect((await reader.readShare(LINK))?.size).toBeNull()
  })

  it.each([
    ['the stack refuses the sharecode', () => reply(403, {})],
    ['the stack answers nothing readable', () => new Response('<html>')],
    ['the permissions name no file', () => reply(200, permissions({}))],
    [
      'the permissions are on no files',
      () =>
        reply(
          200,
          permissions({ x: { type: 'io.cozy.contacts', values: ['c'] } })
        )
    ]
  ])('says null when %s', async (_, answer) => {
    const { reader } = readerWith(answer)

    expect(await reader.readShare(LINK)).toBeNull()
  })

  it('says null when the file cannot be read after the permissions were', async () => {
    const { reader } = readerWith(({ url }) =>
      url.endsWith('/permissions/self')
        ? reply(200, permissions(files('f-1')))
        : reply(500, {})
    )

    expect(await reader.readShare(LINK)).toBeNull()
  })

  it('says null, and does not throw, when the network fails', async () => {
    const reader = new TwakeDriveShareReader(() =>
      Promise.reject(new TypeError('Failed to fetch'))
    )

    await expect(reader.readShare(LINK)).resolves.toBeNull()
  })
})

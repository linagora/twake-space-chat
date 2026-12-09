// What a message of a room sends to the Drive of the user: a file saved in the
// folder « Twake Chat » (created when absent), never over another file (a
// taken name gets « (2) », « (3) »…), and an error when Drive cannot be
// reached (Clément, 2026-12-09). The stack is the cozy-stack API, played by a
// small fake of its folders.
import { createSdk, type Sdk } from '@linagora/twake-sdk'

import { TwakeDriveFiles } from './TwakeDriveFiles'
import { WorkplaceStack } from './WorkplaceStack'

const FOLDER = 'Twake Chat'

interface Upload {
  dirId: string
  name: string
  type: string | null
  bytes: number[]
}

/** The files API of a cozy-stack: a root, maybe « Twake Chat », its files. */
class FakeStack {
  folderId: string | null
  files: string[]
  uploads: Upload[] = []
  folderCreations = 0
  /** Answers every request with this status, or fails the network. */
  failWith: number | 'network' | null = null
  signedIn = true
  signIns = 0

  constructor(folder: { id: string; files: string[] } | null = null) {
    this.folderId = folder?.id ?? null
    this.files = folder?.files ?? []
  }

  private answer(status: number, body: unknown = {}): Response {
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/vnd.api+json' }
    })
  }

  fetch = async (path: string, init: RequestInit = {}): Promise<Response> => {
    if (this.failWith === 'network') throw new TypeError('network down')
    if (this.failWith !== null) return this.answer(this.failWith)
    const url = new URL(path, 'https://alice.twake.app')
    const method = init.method ?? 'GET'
    const params = url.searchParams

    if (
      method === 'GET' &&
      url.pathname === '/files/metadata' &&
      params.get('Path') === `/${FOLDER}`
    )
      return this.folderId === null
        ? this.answer(404)
        : this.answer(200, { data: { id: this.folderId } })

    if (
      method === 'POST' &&
      url.pathname === '/files/io.cozy.files.root-dir' &&
      params.get('Type') === 'directory' &&
      params.get('Name') === FOLDER
    ) {
      this.folderCreations += 1
      this.folderId = 'folder-created'
      return this.answer(201, { data: { id: this.folderId } })
    }

    if (method === 'POST' && url.pathname === `/files/${this.folderId ?? ''}`) {
      const name = params.get('Name') ?? ''
      if (this.files.includes(name)) return this.answer(409)
      this.files.push(name)
      const body = init.body
      const bytes = body
        ? Array.from(new Uint8Array(await new Response(body).arrayBuffer()))
        : []
      this.uploads.push({
        dirId: this.folderId ?? '',
        name,
        type: new Headers(init.headers).get('Content-Type'),
        bytes
      })
      return this.answer(201, { data: { id: `file-${name}` } })
    }
    return this.answer(404)
  }

  asStack(): WorkplaceStack {
    // The real client of the SDK, its calls to the stack answered by this fake
    const sdk = Object.assign(
      createSdk({ platformURL: 'https://alice.twake.app' }),
      {
        fetch: this.fetch
      }
    )
    const isSignedIn = (): boolean => this.signedIn
    const signIn = (): Promise<void> => {
      this.signIns += 1
      this.signedIn = true
      return Promise.resolve()
    }
    class FakeWorkplaceStack extends WorkplaceStack {
      override sdk(): Promise<Sdk> {
        return Promise.resolve(sdk)
      }
      override isSignedIn(): boolean {
        return isSignedIn()
      }
      override signIn(): Promise<void> {
        return signIn()
      }
    }
    return new FakeWorkplaceStack(
      'https://alice.twake.app',
      {
        getIdToken: () => null,
        getEmail: () => null,
        getWorkplaceFqdn: () => null,
        startLoginSilently: () => Promise.resolve()
      },
      'alice'
    )
  }
}

const photo = (
  name = 'holiday.png'
): { name: string; mimeType: string; data: ArrayBuffer } => ({
  name,
  mimeType: 'image/png',
  data: new Uint8Array([1, 2, 3]).buffer
})

describe('TwakeDriveFiles.saveFile', () => {
  it('saves the bytes in the folder « Twake Chat » with the type of the file, and gives back the name', async () => {
    const stack = new FakeStack({ id: 'folder-1', files: [] })

    const saved = await new TwakeDriveFiles(stack.asStack()).saveFile(photo())

    expect(saved).toBe('holiday.png')
    expect(stack.uploads).toEqual([
      {
        dirId: 'folder-1',
        name: 'holiday.png',
        type: 'image/png',
        bytes: [1, 2, 3]
      }
    ])
    expect(stack.folderCreations).toBe(0)
  })

  it('creates the folder when there is none, then saves in it', async () => {
    const stack = new FakeStack(null)

    await new TwakeDriveFiles(stack.asStack()).saveFile(photo())

    expect(stack.folderCreations).toBe(1)
    expect(stack.uploads.map(upload => upload.dirId)).toEqual([
      'folder-created'
    ])
  })

  it('keeps a name with spaces and accents whole', async () => {
    const stack = new FakeStack({ id: 'folder-1', files: [] })

    const saved = await new TwakeDriveFiles(stack.asStack()).saveFile(
      photo('Été à la mer #1.png')
    )

    expect(saved).toBe('Été à la mer #1.png')
    expect(stack.uploads[0]?.name).toBe('Été à la mer #1.png')
  })

  it('never writes over a file: a taken name gets « (2) » before its extension', async () => {
    const stack = new FakeStack({ id: 'folder-1', files: ['holiday.png'] })

    const saved = await new TwakeDriveFiles(stack.asStack()).saveFile(photo())

    expect(saved).toBe('holiday (2).png')
    expect(stack.files).toEqual(['holiday.png', 'holiday (2).png'])
    expect(stack.uploads[0]?.bytes).toEqual([1, 2, 3])
  })

  it('goes on to « (3) » when « (2) » is taken too', async () => {
    const stack = new FakeStack({
      id: 'folder-1',
      files: ['holiday.png', 'holiday (2).png']
    })

    const saved = await new TwakeDriveFiles(stack.asStack()).saveFile(photo())

    expect(saved).toBe('holiday (3).png')
  })

  it('numbers a dotfile after its whole name, not before it', async () => {
    const stack = new FakeStack({ id: 'folder-1', files: ['.bashrc'] })

    const saved = await new TwakeDriveFiles(stack.asStack()).saveFile(
      photo('.bashrc')
    )

    expect(saved).toBe('.bashrc (2)')
  })

  it('numbers a one-letter name before its extension', async () => {
    const stack = new FakeStack({ id: 'folder-1', files: ['a.txt'] })

    const saved = await new TwakeDriveFiles(stack.asStack()).saveFile(
      photo('a.txt')
    )

    expect(saved).toBe('a (2).txt')
  })

  it('still finds a free name at « (10) » when « (2) » to « (9) » are taken', async () => {
    const taken = [
      'holiday.png',
      ...Array.from(
        { length: 8 },
        (_, index) => `holiday (${String(index + 2)}).png`
      )
    ]
    const stack = new FakeStack({ id: 'folder-1', files: taken })

    const saved = await new TwakeDriveFiles(stack.asStack()).saveFile(photo())

    expect(saved).toBe('holiday (10).png')
  })

  it('rejects when every name up to « (10) » is taken, instead of looping', async () => {
    const taken = [
      'holiday.png',
      ...Array.from(
        { length: 9 },
        (_, index) => `holiday (${String(index + 2)}).png`
      )
    ]
    const stack = new FakeStack({ id: 'folder-1', files: taken })

    await expect(
      new TwakeDriveFiles(stack.asStack()).saveFile(photo())
    ).rejects.toThrow()
    expect(stack.uploads).toEqual([])
  })

  it('rejects when Drive cannot be reached', async () => {
    const stack = new FakeStack({ id: 'folder-1', files: [] })
    stack.failWith = 'network'

    await expect(
      new TwakeDriveFiles(stack.asStack()).saveFile(photo())
    ).rejects.toThrow()
  })

  it('rejects when Drive answers an error, and saves nothing', async () => {
    const stack = new FakeStack({ id: 'folder-1', files: [] })
    stack.failWith = 500

    await expect(
      new TwakeDriveFiles(stack.asStack()).saveFile(photo())
    ).rejects.toThrow()
    expect(stack.uploads).toEqual([])
  })
})

describe('TwakeDriveFiles sign-in', () => {
  it('is signed in as the stack of the workplace is, and signs in through it', async () => {
    const stack = new FakeStack({ id: 'folder-1', files: [] })
    stack.signedIn = false
    const files = new TwakeDriveFiles(stack.asStack())

    expect(files.isSignedIn()).toBe(false)
    await files.signIn()

    expect(stack.signIns).toBe(1)
    expect(files.isSignedIn()).toBe(true)
  })
})

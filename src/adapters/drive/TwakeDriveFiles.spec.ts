/** @jest-environment jsdom */
// What a message of a room sends to the Drive of the user (Clément,
// 2026-12-10): « Save to Drive » goes through the UPLOAD intent of Twake
// Drive, local-files shape, never through the files API of the stack. The
// files reach the service at the handshake (`sendData` of cozy-interapp,
// which replaces the data of the intent before `ready`): a `File` cannot go
// through the JSON of the stack.
import Intents from 'cozy-interapp'

import { TwakeDriveFiles } from './TwakeDriveFiles'
import { WorkplaceStack } from './WorkplaceStack'
import { sso, stackAnswer, TOKEN_EXCHANGE } from './testing'

interface Handshake {
  folderId?: unknown
  files?: File[]
}

/** The Drive of the fake: what it received, what it answers. */
class FakeDrive {
  /** The documents `done` resolves with; or the error of the intent. */
  outcome: { done: { name: string }[] } | { error: Error } = { done: [] }
  action: unknown
  doctype: unknown
  createData: unknown
  /** The data the service gets at the handshake: the last one sent, or the one of the intent. */
  handshake: Handshake | undefined
  requests: string[] = []
  /** What the frame left in the page once the intent settled. */
  elements: HTMLElement[] = []

  install(): () => void {
    const realFetch = global.fetch
    global.fetch = jest.fn((input: string | URL) => {
      this.requests.push(input.toString())
      return stackAnswer(TOKEN_EXCHANGE)
    }) as never
    const create = jest
      .spyOn(Intents.prototype, 'create')
      .mockImplementation((action, doctype, data) => {
        this.action = action
        this.doctype = doctype
        this.createData = data
        this.handshake = data as Handshake
        return Object.assign(Promise.resolve({ id: 'intent-1' }), {
          start: (element: HTMLElement) => {
            const frame = document.createElement('iframe')
            element.appendChild(frame)
            this.elements.push(element)
            const settled = new Promise((resolve, reject) => {
              // The service answers once the caller had its turn to hand the data
              setTimeout(() => {
                if ('error' in this.outcome) reject(this.outcome.error)
                else resolve(this.outcome.done)
              }, 0)
            })
            return Object.assign(settled, {
              sendData: (next: Handshake) => {
                this.handshake = next
              },
              stop: () => {
                frame.remove()
              }
            })
          }
        }) as never
      })
    return () => {
      global.fetch = realFetch
      create.mockRestore()
    }
  }
}

const REPORT = {
  name: 'report.pdf',
  mimeType: 'application/pdf',
  data: new Uint8Array([1, 2, 3]).buffer
}

function filesOf(sso_ = sso): TwakeDriveFiles {
  return new TwakeDriveFiles(
    new WorkplaceStack('https://{workplaceFqdn}', sso_, 'alice')
  )
}

describe('TwakeDriveFiles.saveFile', () => {
  let drive: FakeDrive
  let restore: () => void

  beforeEach(() => {
    drive = new FakeDrive()
    restore = drive.install()
  })
  afterEach(() => {
    restore()
    document.body.replaceChildren()
  })

  it('asks Drive for an UPLOAD intent on io.cozy.files', async () => {
    drive.outcome = { done: [{ name: 'report.pdf' }] }
    await filesOf().saveFile(REPORT)
    expect(drive.action).toBe('UPLOAD')
    expect(drive.doctype).toBe('io.cozy.files')
  })

  it('hands the Chat folder of Downloads and the file, with its name, type and bytes, to the service', async () => {
    drive.outcome = { done: [{ name: 'report.pdf' }] }
    await filesOf().saveFile(REPORT)
    expect(drive.handshake?.folderId).toBe('io.cozy.apps/chat')
    const files = drive.handshake?.files ?? []
    expect(files).toHaveLength(1)
    const [file] = files
    expect(file).toBeInstanceOf(File)
    expect(file?.name).toBe('report.pdf')
    expect(file?.type).toBe('application/pdf')
    expect(
      Array.from(new Uint8Array(await new Response(file).arrayBuffer()))
    ).toEqual([1, 2, 3])
  })

  it('resolves the name Drive stored', async () => {
    drive.outcome = { done: [{ name: 'report.pdf' }] }
    expect(await filesOf().saveFile(REPORT)).toBe('report.pdf')
  })

  it('resolves the name Drive adjusted on a collision', async () => {
    drive.outcome = { done: [{ name: 'report (1).pdf' }] }
    expect(await filesOf().saveFile(REPORT)).toBe('report (1).pdf')
  })

  it('reads the name in the attributes of the stored document too', async () => {
    drive.outcome = {
      done: [{ attributes: { name: 'report (2).pdf' } } as never]
    }
    expect(await filesOf().saveFile(REPORT)).toBe('report (2).pdf')
  })

  it('rejects when the intent ends in error', async () => {
    drive.outcome = { error: new Error('quota exceeded') }
    await expect(filesOf().saveFile(REPORT)).rejects.toThrow('quota exceeded')
  })

  it('rejects when the stack cannot be signed in, and asks Drive nothing', async () => {
    const signedOut = { ...sso, getIdToken: (): null => null }
    await expect(filesOf(signedOut).saveFile(REPORT)).rejects.toThrow()
    expect(drive.action).toBeUndefined()
  })

  it('never calls the files API of the stack', async () => {
    drive.outcome = { done: [{ name: 'report.pdf' }] }
    await filesOf().saveFile(REPORT)
    expect(drive.requests.filter(url => url.includes('/files'))).toEqual([])
  })

  it('leaves no frame in the page once the file is stored', async () => {
    drive.outcome = { done: [{ name: 'report.pdf' }] }
    await filesOf().saveFile(REPORT)
    expect(drive.elements).not.toHaveLength(0)
    expect(document.body.children).toHaveLength(0)
  })

  it('leaves no frame in the page when the intent failed', async () => {
    drive.outcome = { error: new Error('quota exceeded') }
    await filesOf()
      .saveFile(REPORT)
      .catch(() => undefined)
    expect(drive.elements).not.toHaveLength(0)
    expect(document.body.children).toHaveLength(0)
  })
})

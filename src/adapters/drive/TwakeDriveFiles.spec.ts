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
  /**
   * The documents `done` resolves with; the error of the intent; or the user
   * who cancelled (cozy-interapp resolves a cancel with null).
   */
  outcome:
    | { done: Record<string, unknown>[] }
    | { error: Error }
    | { cancelled: true } = { done: [] }
  /** Whether the element the intent was started in was hidden. */
  hiddenAtStart: boolean | undefined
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
            this.hiddenAtStart = element.hidden === true
            const settled = new Promise((resolve, reject) => {
              // The service answers once the caller had its turn to hand the data
              setTimeout(() => {
                if ('error' in this.outcome) reject(this.outcome.error)
                else if ('cancelled' in this.outcome) resolve(null)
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
    drive.outcome = { done: [{ _id: 'file-1', name: 'report.pdf' }] }
    await filesOf().saveFile(REPORT)
    expect(drive.action).toBe('UPLOAD')
    expect(drive.doctype).toBe('io.cozy.files')
  })

  it('hands the Chat folder of Downloads and the file, with its name, type and bytes, to the service', async () => {
    drive.outcome = { done: [{ _id: 'file-1', name: 'report.pdf' }] }
    await filesOf().saveFile(REPORT)
    expect(drive.handshake?.folderId).toBe('io.cozy.apps/chat')
    const files = drive.handshake?.files ?? []
    expect(files).toHaveLength(1)
    const [file] = files
    expect(file).toBeInstanceOf(File)
    expect(file?.name).toBe('report.pdf')
    expect(file?.type).toBe('application/pdf')
    const bytes = await new Promise<ArrayBuffer>(resolve => {
      const reader = new FileReader()
      reader.onload = () => {
        resolve(reader.result as ArrayBuffer)
      }
      reader.readAsArrayBuffer(file ?? new Blob())
    })
    expect(Array.from(new Uint8Array(bytes))).toEqual([1, 2, 3])
  })

  it('resolves the id and the name Drive stored', async () => {
    drive.outcome = { done: [{ _id: 'file-1', name: 'report.pdf' }] }
    expect(await filesOf().saveFile(REPORT)).toEqual({
      id: 'file-1',
      name: 'report.pdf'
    })
  })

  it('resolves the name Drive adjusted on a collision', async () => {
    drive.outcome = { done: [{ _id: 'file-2', name: 'report (1).pdf' }] }
    expect(await filesOf().saveFile(REPORT)).toEqual({
      id: 'file-2',
      name: 'report (1).pdf'
    })
  })

  it('reads the id and the name in the document the other way Drive gives it', async () => {
    drive.outcome = {
      done: [{ id: 'file-3', attributes: { name: 'report (2).pdf' } }]
    }
    expect(await filesOf().saveFile(REPORT)).toEqual({
      id: 'file-3',
      name: 'report (2).pdf'
    })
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
    drive.outcome = { done: [{ _id: 'file-1', name: 'report.pdf' }] }
    await filesOf().saveFile(REPORT)
    expect(drive.requests.filter(url => url.includes('/files'))).toEqual([])
  })

  it('leaves no frame in the page once the file is stored', async () => {
    drive.outcome = { done: [{ _id: 'file-1', name: 'report.pdf' }] }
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

describe('TwakeDriveFiles.organizeFile', () => {
  let drive: FakeDrive
  let restore: () => void
  const MOVED = {
    _id: 'file-1',
    name: 'report.pdf',
    path: '/Projects/report.pdf'
  }

  beforeEach(() => {
    drive = new FakeDrive()
    restore = drive.install()
  })
  afterEach(() => {
    restore()
    document.body.replaceChildren()
  })

  it('asks Drive for a MOVE intent on io.cozy.files', async () => {
    drive.outcome = { done: [MOVED] }
    await filesOf().organizeFile('file-1', 'Save to')
    expect(drive.action).toBe('MOVE')
    expect(drive.doctype).toBe('io.cozy.files')
  })

  it('hands Drive the id of the saved file and the label of the confirm button', async () => {
    drive.outcome = { done: [MOVED] }
    await filesOf().organizeFile('file-1', 'Enregistrer dans')
    expect(drive.createData).toEqual({
      fileIds: ['file-1'],
      confirmLabel: 'Enregistrer dans'
    })
  })

  it('shows the picker of Drive: its frame is not in a hidden element', async () => {
    drive.outcome = { done: [MOVED] }
    await filesOf().organizeFile('file-1', 'Save to')
    expect(drive.hiddenAtStart).toBe(false)
  })

  it('resolves the name and the path of the file once moved', async () => {
    drive.outcome = { done: [MOVED] }
    expect(await filesOf().organizeFile('file-1', 'Save to')).toEqual({
      name: 'report.pdf',
      path: '/Projects/report.pdf'
    })
  })

  it('resolves null when the user cancels the picker, which owns the cancellation', async () => {
    drive.outcome = { cancelled: true }
    expect(await filesOf().organizeFile('file-1', 'Save to')).toBeNull()
  })

  it('rejects when the intent ends in error', async () => {
    drive.outcome = { error: new Error('invalid_config') }
    await expect(filesOf().organizeFile('file-1', 'Save to')).rejects.toThrow(
      'invalid_config'
    )
  })

  it('rejects when the stack cannot be signed in, and asks Drive nothing', async () => {
    const signedOut = { ...sso, getIdToken: (): null => null }
    await expect(
      filesOf(signedOut).organizeFile('file-1', 'Save to')
    ).rejects.toThrow()
    expect(drive.action).toBeUndefined()
  })

  it('never calls the files API of the stack', async () => {
    drive.outcome = { done: [MOVED] }
    await filesOf().organizeFile('file-1', 'Save to')
    expect(drive.requests.filter(url => url.includes('/files'))).toEqual([])
  })

  it('leaves no frame in the page, moved, cancelled or failed', async () => {
    for (const outcome of [
      { done: [MOVED] },
      { cancelled: true as const },
      { error: new Error('boom') }
    ]) {
      drive.outcome = outcome
      await filesOf()
        .organizeFile('file-1', 'Save to')
        .catch(() => undefined)
      expect(document.body.children).toHaveLength(0)
    }
  })
})

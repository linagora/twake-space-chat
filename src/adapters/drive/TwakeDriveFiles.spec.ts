/** @jest-environment jsdom */
// What a message of a room sends to the Drive of the user (Clément,
// 2026-12-10): « Save to Drive » goes through the UPLOAD intent of Twake
// Drive, local-files shape, never through the files API of the stack. The
// files reach the service at the handshake (`sendData` of cozy-interapp,
// which replaces the data of the intent before `ready`): a `File` cannot go
// through the JSON of the stack.
import { waitFor } from '@testing-library/react'
import Intents from 'cozy-interapp'

import { TwakeDriveFiles } from './TwakeDriveFiles'
import { WorkplaceStack } from './WorkplaceStack'
import { sso, stackAnswer, TOKEN_EXCHANGE } from './testing'

interface Handshake {
  folderId?: unknown
  files?: File[]
  references?: unknown
}

type Outcome =
  | { done: unknown }
  | { error: Error }
  // cozy-interapp resolves a cancel with null
  | { cancelled: true }

/** The Drive of the fake: what it received, what it answers. */
class FakeDrive {
  /** The documents `done` resolves with; or the error of the intent. */
  outcome: Outcome = { done: [] }
  /** Answers per intent, from the data it was created with; default: `outcome`. */
  respond: ((action: string, data: unknown) => Outcome) | undefined
  /** Every intent created, in order. */
  creates: { action: string; doctype: string; data: unknown }[] = []
  /** The options Chat gave `start` (cozy-interapp's `onReadyToUse`). */
  startOptions: { onReadyToUse?: () => void }[] = []
  /** The service says `readyToUse` as soon as it is shown. */
  isReadyAtOnce = false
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
  /** The service never answers: the intent stays open until it is stopped. */
  isOpenEnded = false
  /** How many started intents were stopped. */
  stops = 0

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
        this.creates.push({
          action,
          doctype,
          data
        })
        const outcome = this.respond?.(action, data) ?? this.outcome
        this.handshake = data as Handshake
        return Object.assign(Promise.resolve({ id: 'intent-1' }), {
          start: (
            element: HTMLElement,
            options?: { onReadyToUse?: () => void }
          ) => {
            this.startOptions.push(options ?? {})
            if (this.isReadyAtOnce) options?.onReadyToUse?.()
            const frame = document.createElement('iframe')
            element.appendChild(frame)
            this.elements.push(element)
            this.hiddenAtStart = element.hidden === true
            const settled = new Promise((resolve, reject) => {
              if (this.isOpenEnded) return
              // The service answers once the caller had its turn to hand the data
              setTimeout(() => {
                // Like uploadFiles.js of Drive: `references`, when present, has one entry per file
                const { references, files } = this.handshake ?? {}
                if (
                  this.action === 'UPLOAD' &&
                  Array.isArray(references) &&
                  references.length !== (files?.length ?? 0)
                ) {
                  reject(new Error('references do not match the files'))
                } else if ('error' in outcome) reject(outcome.error)
                else if ('cancelled' in outcome) resolve(null)
                else resolve(outcome.done)
              }, 0)
            })
            return Object.assign(settled, {
              sendData: (next: Handshake) => {
                this.handshake = next
              },
              stop: () => {
                this.stops += 1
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
      fileId: 'file-1',
      name: 'report.pdf'
    })
  })

  it('resolves the name Drive adjusted on a collision', async () => {
    drive.outcome = { done: [{ _id: 'file-2', name: 'report (1).pdf' }] }
    expect(await filesOf().saveFile(REPORT)).toEqual({
      fileId: 'file-2',
      name: 'report (1).pdf'
    })
  })

  it('reads the id and the name in the document the other way Drive gives it', async () => {
    drive.outcome = {
      done: [{ id: 'file-3', attributes: { name: 'report (2).pdf' } }]
    }
    expect(await filesOf().saveFile(REPORT)).toEqual({
      fileId: 'file-3',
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

// See in Drive (Clément, 2026-12-10): the save gives Drive a reference, the
// event id of the message, and Drive finds the file again through LOOKUP.
const EVENT = '$abc_DEF-123'

describe('TwakeDriveFiles.saveFile, reference and file id', () => {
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

  it('hands the event id as the one reference of the file, in the chat doctype', async () => {
    drive.outcome = { done: [{ id: 'file-1', name: 'report.pdf' }] }
    await filesOf().saveFile({ ...REPORT, reference: EVENT })
    expect(drive.handshake?.references).toEqual([
      { type: 'io.cozy.chat.attachments', id: EVENT }
    ])
  })

  it('hands no reference without one', async () => {
    drive.outcome = { done: [{ id: 'file-1', name: 'report.pdf' }] }
    await filesOf().saveFile(REPORT)
    expect(drive.handshake).not.toHaveProperty('references')
  })

  it.each(['event', '$', '$a:b', '$a/b', `$${'a'.repeat(256)}`])(
    'never hands %s, which has not the shape of an event id; the file is saved all the same',
    async reference => {
      drive.outcome = { done: [{ id: 'file-1', name: 'report.pdf' }] }
      await expect(
        filesOf().saveFile({ ...REPORT, reference })
      ).resolves.toEqual({ name: 'report.pdf', fileId: 'file-1' })
      expect(drive.handshake).not.toHaveProperty('references')
    }
  )

  it('accepts an event id of 256 characters', async () => {
    const long = `$${'a'.repeat(255)}`
    drive.outcome = { done: [{ id: 'file-1', name: 'report.pdf' }] }
    await filesOf().saveFile({ ...REPORT, reference: long })
    expect(drive.handshake?.references).toEqual([
      { type: 'io.cozy.chat.attachments', id: long }
    ])
  })

  describe('on a Drive that does not know the chat doctype', () => {
    const unknown = new Error('Unsupported reference')
    const sent = (data: unknown): unknown => (data as Handshake).references

    it('sends the upload again without references, and the save works', async () => {
      drive.respond = (_action, data) =>
        sent(data)
          ? { error: unknown }
          : { done: [{ id: 'file-9', name: 'report.pdf' }] }
      await expect(
        filesOf().saveFile({ ...REPORT, reference: EVENT })
      ).resolves.toEqual({ name: 'report.pdf', fileId: 'file-9' })
      expect(drive.creates.map(c => c.action)).toEqual(['UPLOAD', 'UPLOAD'])
      expect(sent(drive.creates[0]?.data)).toBeTruthy()
      expect(drive.creates[1]?.data).not.toHaveProperty('references')
      expect((drive.creates[1]?.data as Handshake).files).toHaveLength(1)
    })

    it('fails the save when the second attempt fails too', async () => {
      drive.respond = (_action, data) =>
        sent(data) ? { error: unknown } : { error: new Error('quota exceeded') }
      await expect(
        filesOf().saveFile({ ...REPORT, reference: EVENT })
      ).rejects.toThrow('quota exceeded')
      expect(drive.creates).toHaveLength(2)
    })

    it('does not send the upload again when Drive failed for another reason', async () => {
      drive.outcome = { error: new Error('quota exceeded') }
      await expect(
        filesOf().saveFile({ ...REPORT, reference: EVENT })
      ).rejects.toThrow('quota exceeded')
      expect(drive.creates).toHaveLength(1)
    })

    it('leaves no frame in the page after the second attempt', async () => {
      drive.respond = (_action, data) =>
        sent(data) ? { error: unknown } : { done: [{ name: 'report.pdf' }] }
      await filesOf().saveFile({ ...REPORT, reference: EVENT })
      expect(document.querySelectorAll('iframe')).toHaveLength(0)
    })

    it('never retries a save without reference', async () => {
      drive.outcome = { error: new Error('quota exceeded') }
      await expect(filesOf().saveFile(REPORT)).rejects.toThrow('quota exceeded')
      expect(drive.creates).toHaveLength(1)
    })
  })

  it('resolves the name and the id of the file Drive stored', async () => {
    drive.outcome = { done: [{ id: 'file-1', name: 'report (1).pdf' }] }
    await expect(filesOf().saveFile(REPORT)).resolves.toEqual({
      name: 'report (1).pdf',
      fileId: 'file-1'
    })
  })

  it('reads the id in `_id` of the stored document too', async () => {
    drive.outcome = { done: [{ _id: 'file-2', name: 'report.pdf' }] }
    expect((await filesOf().saveFile(REPORT)).fileId).toBe('file-2')
  })

  it('resolves no id when the stored document gives none', async () => {
    drive.outcome = { done: [{ name: 'report.pdf' }] }
    expect((await filesOf().saveFile(REPORT)).fileId).toBeNull()
  })
})

describe('TwakeDriveFiles.lookupFiles', () => {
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

  const refs = (ids: string[]): unknown =>
    ids.map(id => ({ type: 'io.cozy.chat.attachments', id }))

  it('asks Drive for a LOOKUP intent on io.cozy.files with one reference per event id', async () => {
    drive.outcome = { done: { files: { $a: { fileId: 'f-a' }, $b: null } } }
    await filesOf().lookupFiles(['$a', '$b'])
    expect(drive.creates).toEqual([
      {
        action: 'LOOKUP',
        doctype: 'io.cozy.files',
        data: { references: refs(['$a', '$b']) }
      }
    ])
  })

  it('maps the event ids Drive found to their file, and leaves out the others', async () => {
    drive.outcome = { done: { files: { $a: { fileId: 'f-a' }, $b: null } } }
    const found = await filesOf().lookupFiles(['$a', '$b'])
    expect(Array.from(found.entries())).toEqual([['$a', 'f-a']])
  })

  it('asks Drive nothing for no event id, and finds nothing', async () => {
    const found = await filesOf().lookupFiles([])
    expect(found.size).toBe(0)
    expect(drive.creates).toEqual([])
  })

  it('never sends an id that has not the shape of an event id', async () => {
    drive.outcome = { done: { files: { $a: { fileId: 'f-a' } } } }
    const found = await filesOf().lookupFiles([
      'nope',
      '$a',
      '$x:y',
      `$${'a'.repeat(256)}`
    ])
    expect(drive.creates).toHaveLength(1)
    expect(drive.creates[0]?.data).toEqual({ references: refs(['$a']) })
    expect(Array.from(found.keys())).toEqual(['$a'])
  })

  it('asks Drive nothing when no id has the shape', async () => {
    const found = await filesOf().lookupFiles(['nope', '$a:b'])
    expect(found.size).toBe(0)
    expect(drive.creates).toEqual([])
  })

  it('sends 100 ids in one intent, 101 in two', async () => {
    const ids = Array.from({ length: 101 }, (_unused, i) => `$e${String(i)}`)
    drive.respond = () => ({ done: { files: {} } })
    await filesOf().lookupFiles(ids.slice(0, 100))
    expect(drive.creates).toHaveLength(1)

    drive.creates = []
    await filesOf().lookupFiles(ids)
    expect(drive.creates).toHaveLength(2)
    const sizes = drive.creates.map(
      create => (create.data as { references: unknown[] }).references.length
    )
    expect(sizes).toEqual([100, 1])
  })

  it('joins the answers of the chunks', async () => {
    const ids = Array.from({ length: 150 }, (_unused, i) => `$e${String(i)}`)
    drive.respond = (_action, data) => {
      const sent = (data as { references: { id: string }[] }).references
      return {
        done: {
          files: Object.fromEntries(
            sent.map(({ id }) => [id, { fileId: `file-${id}` }])
          )
        }
      }
    }
    const found = await filesOf().lookupFiles(ids)
    expect(found.size).toBe(150)
    expect(found.get('$e0')).toBe('file-$e0')
    expect(found.get('$e149')).toBe('file-$e149')
  })

  it('rejects when Drive answers an error', async () => {
    drive.outcome = { error: new Error('no service for LOOKUP') }
    await expect(filesOf().lookupFiles(['$a'])).rejects.toThrow(
      'no service for LOOKUP'
    )
  })

  it('rejects when one chunk fails: no half answer', async () => {
    const ids = Array.from({ length: 101 }, (_unused, i) => `$e${String(i)}`)
    let calls = 0
    drive.respond = () => {
      calls += 1
      return calls === 1
        ? { done: { files: {} } }
        : { error: new Error('lookup failed') }
    }
    await expect(filesOf().lookupFiles(ids)).rejects.toThrow('lookup failed')
  })

  it('rejects when the stack cannot be signed in, and asks Drive nothing', async () => {
    const signedOut = { ...sso, getIdToken: (): null => null }
    await expect(filesOf(signedOut).lookupFiles(['$a'])).rejects.toThrow()
    expect(drive.creates).toEqual([])
  })

  it('leaves no frame in the page, whatever the answer', async () => {
    drive.outcome = { done: { files: { $a: null } } }
    await filesOf().lookupFiles(['$a'])
    drive.outcome = { error: new Error('nope') }
    await filesOf()
      .lookupFiles(['$a'])
      .catch(() => undefined)
    expect(drive.elements).not.toHaveLength(0)
    expect(document.body.children).toHaveLength(0)
  })

  it('shows no frame: it runs in a hidden one', async () => {
    drive.outcome = { done: { files: {} } }
    const hidden: boolean[] = []
    const observer = new MutationObserver(records => {
      for (const record of records)
        record.addedNodes.forEach(node => {
          if (node instanceof HTMLElement) hidden.push(Boolean(node.hidden))
        })
    })
    observer.observe(document.body, { childList: true })
    await filesOf().lookupFiles(['$a'])
    observer.disconnect()
    expect(hidden).toEqual([true])
  })
})

describe('TwakeDriveFiles.openFile', () => {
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

  it('asks Drive for an OPEN intent on io.cozy.files with the id of the file', async () => {
    drive.outcome = { done: undefined }
    await filesOf().openFile(document.createElement('div'), 'file-1', {
      onReady: () => undefined
    })
    expect(drive.creates).toEqual([
      { action: 'OPEN', doctype: 'io.cozy.files', data: { id: 'file-1' } }
    ])
  })

  it('shows the viewer in the container it is given', async () => {
    drive.outcome = { done: undefined }
    const container = document.createElement('div')
    await filesOf().openFile(container, 'file-1', { onReady: () => undefined })
    expect(drive.elements).toContain(container)
  })

  it('says when the viewer shows the file', async () => {
    const onReady = jest.fn()
    drive.outcome = { done: undefined }
    drive.isReadyAtOnce = true
    await filesOf().openFile(document.createElement('div'), 'f', { onReady })
    expect(onReady).toHaveBeenCalled()
  })

  it('resolves when the viewer is closed', async () => {
    drive.outcome = { done: undefined }
    await expect(
      filesOf().openFile(document.createElement('div'), 'file-1', {
        onReady: () => undefined
      })
    ).resolves.toBeUndefined()
  })

  it('rejects when Drive cannot show the file (no OPEN, file not accessible)', async () => {
    drive.outcome = { error: new Error('no service for OPEN') }
    await expect(
      filesOf().openFile(document.createElement('div'), 'file-1', {
        onReady: () => undefined
      })
    ).rejects.toThrow('no service for OPEN')
  })

  it('rejects when the stack cannot be signed in, and asks Drive nothing', async () => {
    const signedOut = { ...sso, getIdToken: (): null => null }
    await expect(
      filesOf(signedOut).openFile(document.createElement('div'), 'file-1', {
        onReady: () => undefined
      })
    ).rejects.toThrow()
    expect(drive.creates).toEqual([])
  })
})

/** What `pending` resolves to, or 'pending' when it has not settled after 200 ms. */
async function settledWithin<T>(pending: Promise<T>): Promise<T | 'pending'> {
  return Promise.race([
    pending,
    new Promise<'pending'>(resolve =>
      setTimeout(() => {
        resolve('pending')
      }, 200)
    )
  ])
}

describe('TwakeDriveFiles.organizeFile', () => {
  let drive: FakeDrive
  let restore: () => void
  // The box of the dialog of Chat: the picker of Drive shows in it, as the viewer
  let container: HTMLElement
  const MOVED = {
    _id: 'file-1',
    name: 'report.pdf',
    path: '/Projects/report.pdf'
  }

  beforeEach(() => {
    drive = new FakeDrive()
    restore = drive.install()
    container = document.createElement('div')
  })
  afterEach(() => {
    restore()
    document.body.replaceChildren()
  })

  it('asks Drive for a MOVE intent on io.cozy.files', async () => {
    drive.outcome = { done: [MOVED] }
    await filesOf().organizeFile(container, 'file-1', 'Save to')
    expect(drive.action).toBe('MOVE')
    expect(drive.doctype).toBe('io.cozy.files')
  })

  it('hands Drive the id of the saved file and the label of the confirm button', async () => {
    drive.outcome = { done: [MOVED] }
    await filesOf().organizeFile(container, 'file-1', 'Enregistrer dans')
    expect(drive.createData).toEqual({
      fileIds: ['file-1'],
      confirmLabel: 'Enregistrer dans'
    })
  })

  it('shows the picker of Drive in the box it is given, never in a hidden element', async () => {
    drive.outcome = { done: [MOVED] }
    await filesOf().organizeFile(container, 'file-1', 'Save to')
    expect(drive.elements).toEqual([container])
    expect(drive.hiddenAtStart).toBe(false)
  })

  it('puts nothing of its own over the page: no layer in the body, the dialog sizes the picker', async () => {
    drive.outcome = { cancelled: true }
    const pending = filesOf().organizeFile(container, 'file-1', 'Save to')
    await Promise.resolve()
    expect(document.body.children).toHaveLength(0)
    await pending
  })

  it('resolves the name and the path of the file once moved', async () => {
    drive.outcome = { done: [MOVED] }
    expect(
      await filesOf().organizeFile(container, 'file-1', 'Save to')
    ).toEqual({
      name: 'report.pdf',
      path: '/Projects/report.pdf'
    })
  })

  it('resolves null when the user cancels the picker, which owns the cancellation', async () => {
    drive.outcome = { cancelled: true }
    expect(
      await filesOf().organizeFile(container, 'file-1', 'Save to')
    ).toBeNull()
  })

  it('rejects when the intent ends in error', async () => {
    drive.outcome = { error: new Error('invalid_config') }
    await expect(
      filesOf().organizeFile(container, 'file-1', 'Save to')
    ).rejects.toThrow('invalid_config')
  })

  it('rejects when the stack cannot be signed in, and asks Drive nothing', async () => {
    const signedOut = { ...sso, getIdToken: (): null => null }
    await expect(
      filesOf(signedOut).organizeFile(container, 'file-1', 'Save to')
    ).rejects.toThrow()
    expect(drive.action).toBeUndefined()
  })

  it('stops the intent of Drive and resolves null when its dialog closes, so nothing stays pending', async () => {
    drive.isOpenEnded = true
    document.body.appendChild(container)
    const pending = filesOf().organizeFile(container, 'file-1', 'Save to')
    await waitFor(() => {
      expect(drive.elements).toEqual([container])
    })

    container.remove()

    expect(await settledWithin(pending)).toBeNull()
    expect(drive.stops).toBe(1)
  })

  it('never calls the files API of the stack', async () => {
    drive.outcome = { done: [MOVED] }
    await filesOf().organizeFile(container, 'file-1', 'Save to')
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
        .organizeFile(container, 'file-1', 'Save to')
        .catch(() => undefined)
      expect(document.body.children).toHaveLength(0)
      expect(container.querySelector('iframe')).toBeNull()
    }
  })
})

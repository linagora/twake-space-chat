/** @jest-environment jsdom */
// The « … » menu of a message, Clément, 2026-12-09:
// - « Copy link » puts the web link of the text on the clipboard and says
//   « Link copied »;
// - « Download › To Twake Drive » opens the file (decrypted), signs in to the
//   Twake SSO within the click when the user is not, saves it in Drive and
//   says « Saved to Drive » (a popup, see useMessageActions.organize.spec), or
//   « Could not save to Twake Drive ».
//   Without Twake Drive in the app, or without a file, there is no such action;
// - See in Drive (Clément, 2026-12-10): an attachment saved to Drive and found
//   again there offers « See in Drive » in place of « To Twake Drive », which
//   opens it in the viewer of Drive in a dialog of Chat. Chat marks what it
//   saves in the room account data and asks Drive (LOOKUP) only for the marked
//   messages, once per opening of the room.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { type ReactElement } from 'react'

import { I18n } from 'twake-i18n'

import { type Attachment } from '@/domain/attachment'
import { aMessage } from '@/test/builders'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { useMessageActions } from './useMessageActions'
import en from '../locales/en.json'

jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/rooms/!r', search: '', hash: '' }),
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined]
}))

const ROOM = '!r'
const URL_ONE = 'https://twake.app/one'
const BYTES = new Uint8Array([1, 2, 3])
const photo: Attachment = {
  kind: 'image',
  name: 'holiday.png',
  mimeType: 'image/png',
  size: 3,
  isEncrypted: true,
  dimensions: { width: 10, height: 10 },
  duration: null
}

let signedIn = true
const signIn = jest.fn()
const saveFile = jest.fn()
const lookupFiles = jest.fn()
const openFile = jest.fn()
const fetchDriveSaves = jest.fn()
const markSavedToDrive = jest.fn()
const trackUiAction = jest.fn()
// Plain functions: `resetMocks` of the Jest config empties every jest.fn
const mockApp: Record<string, unknown> = {
  scribe: null,
  tracking: {
    trackUiAction: (event: unknown) => {
      trackUiAction(event)
    }
  },
  assistant: { askAssistant: () => Promise.resolve({ ok: true }) },
  notifications: {
    fetchActivity: () =>
      Promise.resolve({
        mentions: [],
        threads: [],
        reactions: [],
        missedCalls: []
      }),
    fetchAutoTranslate: () => Promise.resolve(null)
  },
  attachments: {
    openAttachment: () => Promise.resolve({ ok: true, data: BYTES })
  },
  messages: {
    fetchPins: () => Promise.resolve({ canChange: false, messages: [] }),
    fetchSavedMessages: () => Promise.resolve([]),
    setSaved: () => Promise.resolve({ ok: true }),
    fetchDriveSaves: (roomId: string) =>
      fetchDriveSaves(roomId) as Promise<string[]>,
    markSavedToDrive: (roomId: string, eventId: string) =>
      markSavedToDrive(roomId, eventId) as Promise<void>
  },
  rooms: {
    fetchRoomList: () => Promise.resolve([]),
    fetchPermissions: () => Promise.resolve({ canRedact: false }),
    markRoomAsRead: () => Promise.resolve({ ok: true })
  },
  calls: { callControls: {} },
  driveFiles: null
}
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({ app: mockApp, accountKey: 'account' })
}))
jest.mock('./useMyBot', () => ({
  assistantRoomKey: () => ['assistant'],
  useMyBot: () => null,
  useIsMyAssistant: () => ({ isRoom: () => false })
}))
jest.mock('./PersonAvatar', () => ({ PersonAvatar: () => null }))
jest.mock('./displayPreferences', () => ({
  useDisplayPreferences: () => ({ clock: '24h' })
}))

const withLink = aMessage({ id: '$l', text: `see ${URL_ONE} now` })
const withPhoto = aMessage({ id: '$p', text: '', attachment: photo })
const plain = aMessage({ id: '$t', text: 'just words' })

/** What the menu would offer for the message, as buttons. */
function Menu({ message }: { message: typeof plain }): ReactElement {
  const { actionsFor, dialog } = useMessageActions(
    ROOM,
    jest.fn(),
    jest.fn(() => Promise.resolve(undefined)),
    true,
    ROOM
  )
  const actions = actionsFor(message)
  return (
    <>
      {(actions.webLinks ?? []).map(url => (
        <button
          key={url}
          type="button"
          onClick={() => {
            actions.onCopyWebLink?.(url)
          }}
        >
          copy {url}
        </button>
      ))}
      {actions.onSaveToDrive && (
        <button type="button" onClick={actions.onSaveToDrive}>
          to drive
        </button>
      )}
      {actions.onSeeInDrive && (
        <button type="button" onClick={actions.onSeeInDrive}>
          see in drive
        </button>
      )}
      {dialog}
    </>
  )
}

function render(message: typeof plain): void {
  renderWithTheme(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { staleTime: Infinity, retry: false } }
        })
      }
    >
      <I18n
        lang="en"
        defaultLang="en"
        dictRequire={() => en}
        polyglot={null}
        context={null}
      >
        {withToasts(<Menu message={message} />)}
      </I18n>
    </QueryClientProvider>
  )
}

async function click(name: string): Promise<void> {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }))
    await Promise.resolve()
  })
}

const writeText = jest.fn()
beforeEach(() => {
  jest.clearAllMocks()
  mockApp.attachments = {
    openAttachment: () => Promise.resolve({ ok: true, data: BYTES })
  }
  signedIn = true
  writeText.mockResolvedValue(undefined)
  Object.assign(navigator, { clipboard: { writeText } })
  signIn.mockImplementation(() => {
    signedIn = true
    return Promise.resolve()
  })
  saveFile.mockImplementation((file: { name: string }) =>
    Promise.resolve({ name: file.name, fileId: null })
  )
  // A room that saved nothing: Drive is not asked
  fetchDriveSaves.mockResolvedValue([])
  markSavedToDrive.mockResolvedValue(undefined)
  lookupFiles.mockResolvedValue(new Map())
  openFile.mockResolvedValue(undefined)
  mockApp.driveFiles = {
    isSignedIn: () => signedIn,
    signIn: () => signIn() as Promise<void>,
    saveFile: (file: unknown) =>
      saveFile(file) as Promise<{ name: string; fileId: string | null }>,
    lookupFiles: (ids: readonly string[]) =>
      lookupFiles(ids) as Promise<ReadonlyMap<string, string>>,
    openFile: (container: HTMLElement, fileId: string, events: unknown) =>
      openFile(container, fileId, events) as Promise<void>
  }
})

describe('« Copy link » of the web link of a message', () => {
  it('puts the URL on the clipboard and says the link is copied', async () => {
    render(withLink)

    await click(`copy ${URL_ONE}`)

    expect(writeText).toHaveBeenCalledWith(URL_ONE)
    expect((await screen.findByRole('alert')).textContent).toBe('Link copied')
    expect(trackUiAction).toHaveBeenCalledWith({
      name: 'message_web_link_copied',
      roomId: ROOM,
      input: 'pointer'
    })
  })

  it('a clipboard the browser refuses does not say the link is copied', async () => {
    writeText.mockRejectedValue(new Error('denied'))
    render(withLink)

    await click(`copy ${URL_ONE}`)

    expect((await screen.findByRole('alert')).textContent).not.toContain(
      'Link copied'
    )
  })

  it('a message without a web link has none to copy', () => {
    render(plain)

    expect(screen.queryByRole('button', { name: /^copy/ })).toBeNull()
  })
})

describe('« Download › To Twake Drive »', () => {
  it('saves the opened file in Drive under its name, and says so', async () => {
    render(withPhoto)

    await click('to drive')

    expect(saveFile).toHaveBeenCalledTimes(1)
    const [file] = saveFile.mock.calls[0] as [
      { name: string; mimeType: string; data: ArrayBuffer }
    ]
    expect(file.name).toBe('holiday.png')
    expect(file.mimeType).toBe('image/png')
    expect(Array.from(new Uint8Array(file.data))).toEqual([1, 2, 3])
    expect(await screen.findByText('Saved to Drive')).toBeTruthy()
    expect(trackUiAction).toHaveBeenCalledWith({
      name: 'attachment_saved_to_drive',
      roomId: ROOM,
      input: 'pointer'
    })
  })

  it('does not sign in again when the user already is', async () => {
    render(withPhoto)

    await click('to drive')

    expect(signIn).not.toHaveBeenCalled()
  })

  it('signs in to the Twake SSO first when the user is not, then saves', async () => {
    signedIn = false
    render(withPhoto)

    await click('to drive')

    expect(signIn).toHaveBeenCalledTimes(1)
    expect(saveFile).toHaveBeenCalledTimes(1)
    expect(signIn.mock.invocationCallOrder[0]).toBeLessThan(
      saveFile.mock.invocationCallOrder[0] ?? 0
    )
  })

  it('says it could not save when Drive cannot be reached, and tells no success', async () => {
    saveFile.mockRejectedValue(new Error('unreachable'))
    render(withPhoto)

    await click('to drive')

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Could not save to Twake Drive'
    )
    expect(screen.queryByText('Saved to Drive')).toBeNull()
    expect(trackUiAction).not.toHaveBeenCalledWith(
      expect.objectContaining({ name: 'attachment_saved_to_drive' })
    )
  })

  it('says it could not save when the sign-in fails, and saves nothing', async () => {
    signedIn = false
    signIn.mockRejectedValue(new Error('login_required'))
    render(withPhoto)

    await click('to drive')

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Could not save to Twake Drive'
    )
    expect(saveFile).not.toHaveBeenCalled()
  })

  it('says it could not save when the file cannot be opened, and saves nothing', async () => {
    mockApp.attachments = {
      openAttachment: () => Promise.resolve({ ok: false, error: 'failed' })
    }
    render(withPhoto)

    await click('to drive')

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Could not save to Twake Drive'
    )
    expect(saveFile).not.toHaveBeenCalled()
  })

  it('is not offered without Twake Drive', () => {
    mockApp.driveFiles = null
    render(withPhoto)

    expect(screen.queryByRole('button', { name: 'to drive' })).toBeNull()
  })

  it('is not offered for a message without a file', () => {
    render(withLink)

    expect(screen.queryByRole('button', { name: 'to drive' })).toBeNull()
  })
})

describe('« Download › See in Drive »', () => {
  const marked = (ids: string[], found: Record<string, string>): void => {
    fetchDriveSaves.mockResolvedValue(ids)
    lookupFiles.mockResolvedValue(new Map(Object.entries(found)))
  }

  it('is offered, in place of « To Twake Drive », to a saved attachment Drive finds', async () => {
    marked(['$p'], { $p: 'file-1' })
    render(withPhoto)

    expect(
      await screen.findByRole('button', { name: 'see in drive' })
    ).toBeDefined()
    expect(screen.queryByRole('button', { name: 'to drive' })).toBeNull()
  })

  it('asks Drive for the marked messages of the room, once, and nothing else', async () => {
    marked(['$p', '$other'], { $p: 'file-1' })
    render(withPhoto)
    await screen.findByRole('button', { name: 'see in drive' })

    expect(fetchDriveSaves).toHaveBeenCalledWith(ROOM)
    expect(lookupFiles).toHaveBeenCalledTimes(1)
    expect(lookupFiles).toHaveBeenCalledWith(['$p', '$other'])
  })

  it('a room without marks runs no LOOKUP and keeps « To Twake Drive »', async () => {
    marked([], {})
    render(withPhoto)

    expect(
      await screen.findByRole('button', { name: 'to drive' })
    ).toBeDefined()
    expect(lookupFiles).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'see in drive' })).toBeNull()
  })

  it('a marked attachment Drive no longer finds (deleted, in the trash) keeps « To Twake Drive »', async () => {
    marked(['$p'], {})
    render(withPhoto)

    expect(
      await screen.findByRole('button', { name: 'to drive' })
    ).toBeDefined()
    expect(lookupFiles).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: 'see in drive' })).toBeNull()
  })

  it('a LOOKUP Drive fails (no such intent on an older Drive) keeps « To Twake Drive »', async () => {
    fetchDriveSaves.mockResolvedValue(['$p'])
    lookupFiles.mockRejectedValue(new Error('no service for LOOKUP'))
    render(withPhoto)

    expect(
      await screen.findByRole('button', { name: 'to drive' })
    ).toBeDefined()
    expect(screen.queryByRole('button', { name: 'see in drive' })).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('marks that cannot be read keep « To Twake Drive »', async () => {
    fetchDriveSaves.mockRejectedValue(new Error('offline'))
    render(withPhoto)

    expect(
      await screen.findByRole('button', { name: 'to drive' })
    ).toBeDefined()
    expect(lookupFiles).not.toHaveBeenCalled()
  })

  it('a message without a file never offers it, whatever Drive found', async () => {
    marked(['$t'], { $t: 'file-9' })
    render(plain)

    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.queryByRole('button', { name: 'see in drive' })).toBeNull()
  })

  it('without Twake Drive nothing is asked and nothing offered', async () => {
    mockApp.driveFiles = null
    render(withPhoto)

    await act(async () => {
      await Promise.resolve()
    })
    expect(fetchDriveSaves).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'see in drive' })).toBeNull()
  })

  it('opens the file in the viewer of Drive, in a dialog of Chat, and says so to the analytics', async () => {
    marked(['$p'], { $p: 'file-1' })
    render(withPhoto)
    await screen.findByRole('button', { name: 'see in drive' })
    // the port resolves when the viewer closes: keep it open
    openFile.mockReturnValue(new Promise<void>(() => undefined))

    await click('see in drive')

    const dialog = await screen.findByRole('dialog')
    expect(openFile).toHaveBeenCalledTimes(1)
    const [container, fileId] = openFile.mock.calls[0] as [HTMLElement, string]
    expect(fileId).toBe('file-1')
    expect(dialog.contains(container)).toBe(true)
    expect(trackUiAction).toHaveBeenCalledWith({
      name: 'attachment_opened_in_drive',
      roomId: ROOM,
      input: 'pointer'
    })
  })

  it('opens nothing before it is asked', async () => {
    marked(['$p'], { $p: 'file-1' })
    render(withPhoto)
    await screen.findByRole('button', { name: 'see in drive' })

    expect(openFile).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('the dialog goes when the viewer is closed', async () => {
    marked(['$p'], { $p: 'file-1' })
    openFile.mockResolvedValue(undefined)
    render(withPhoto)
    await screen.findByRole('button', { name: 'see in drive' })

    await click('see in drive')

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
  })

  it('says it could not open the file when Drive cannot show it, and closes the dialog', async () => {
    marked(['$p'], { $p: 'file-1' })
    openFile.mockRejectedValue(new Error('no service for OPEN'))
    render(withPhoto)
    await screen.findByRole('button', { name: 'see in drive' })

    await click('see in drive')

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Could not open the file in Twake Drive'
    )
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
  })
})

describe('« To Twake Drive » marks what it saves', () => {
  it('sends the event id of the message as the reference of the file', async () => {
    render(withPhoto)

    await click('to drive')

    expect(saveFile).toHaveBeenCalledWith(
      expect.objectContaining({ reference: '$p' })
    )
  })

  it('writes the mark of the message in the room, once saved', async () => {
    saveFile.mockResolvedValue({ name: 'holiday.png', fileId: 'file-1' })
    render(withPhoto)

    await click('to drive')

    expect(markSavedToDrive).toHaveBeenCalledTimes(1)
    expect(markSavedToDrive).toHaveBeenCalledWith(ROOM, '$p')
  })

  it('the row becomes « See in Drive » at once, without another LOOKUP', async () => {
    saveFile.mockResolvedValue({ name: 'holiday.png', fileId: 'file-1' })
    render(withPhoto)

    await click('to drive')

    expect(
      await screen.findByRole('button', { name: 'see in drive' })
    ).toBeDefined()
    expect(screen.queryByRole('button', { name: 'to drive' })).toBeNull()
    expect(lookupFiles).not.toHaveBeenCalled()
    await click('see in drive')
    expect(
      (openFile.mock.calls[0] as [HTMLElement, string] | undefined)?.[1]
    ).toBe('file-1')
  })

  it('still says « Saved to Drive »', async () => {
    saveFile.mockResolvedValue({ name: 'holiday.png', fileId: 'file-1' })
    render(withPhoto)

    await click('to drive')

    expect(await screen.findByText('Saved to Drive')).toBeTruthy()
  })

  it('a save that gives no file id is marked, and keeps « To Twake Drive » until Drive is asked again', async () => {
    saveFile.mockResolvedValue({ name: 'holiday.png', fileId: null })
    render(withPhoto)

    await click('to drive')

    expect(markSavedToDrive).toHaveBeenCalledWith(ROOM, '$p')
    expect(screen.queryByRole('button', { name: 'see in drive' })).toBeNull()
    expect(screen.getByRole('button', { name: 'to drive' })).toBeDefined()
  })

  it('a mark the homeserver refuses does not turn the save into a failure', async () => {
    saveFile.mockResolvedValue({ name: 'holiday.png', fileId: 'file-1' })
    markSavedToDrive.mockRejectedValue(new Error('M_FORBIDDEN'))
    render(withPhoto)

    await click('to drive')

    expect(await screen.findByText('Saved to Drive')).toBeTruthy()
  })

  it('a failed save writes no mark and keeps « To Twake Drive »', async () => {
    saveFile.mockRejectedValue(new Error('unreachable'))
    render(withPhoto)

    await click('to drive')

    expect(markSavedToDrive).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'to drive' })).toBeDefined()
    expect(screen.queryByRole('button', { name: 'see in drive' })).toBeNull()
  })
})

/** @jest-environment jsdom */
// The « … » menu of a message, Clément, 2026-12-09:
// - « Copy link » puts the web link of the text on the clipboard and says
//   « Link copied »;
// - « Download › To Twake Drive » opens the file (decrypted), signs in to the
//   Twake SSO within the click when the user is not, saves it in Drive and
//   says « Saved to Drive » (a popup, see useMessageActions.organize.spec), or « Could not save to Twake Drive ».
//   Without Twake Drive in the app, or without a file, there is no such action.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen } from '@testing-library/react'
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
    setSaved: () => Promise.resolve({ ok: true })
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
  signedIn = true
  writeText.mockResolvedValue(undefined)
  Object.assign(navigator, { clipboard: { writeText } })
  signIn.mockImplementation(() => {
    signedIn = true
    return Promise.resolve()
  })
  saveFile.mockImplementation((file: { name: string }) =>
    Promise.resolve({ id: 'saved-1', name: file.name })
  )
  mockApp.driveFiles = {
    isSignedIn: () => signedIn,
    signIn: () => signIn() as Promise<void>,
    saveFile: (file: unknown) =>
      saveFile(file) as Promise<{ id: string; name: string }>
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

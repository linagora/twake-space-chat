/** @jest-environment jsdom */
// « Save to Drive » then « Organize » (issue #952, Clément, 2026-12-10):
// - once the file is saved, a popup near the attachment says « Saved to
//   Drive » with an « Organize » button and a close button; left alone it goes
//   by itself after a few seconds; closed or ignored, the file stays in the
//   Chat folder of Drive;
// - « Organize » opens the folder picker of Drive for the saved file (its MOVE
//   intent, which owns the cancellation): confirming moves it, no copy, and a
//   toast says the file name and where it went; cancelling says nothing;
//   a move that fails says so, the file stays where it was saved;
// - the picker shows in the dialog of the app (IntentDialog), centred and sized
//   as the other intents, never in a bare layer of the page, where Drive's
//   picker showed small in a corner (Bob, 2026-12-15): closing the dialog
//   cancels, a move closes it;
// - a save that fails says so and shows no popup; clicks while it saves
//   save once.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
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
const photo: Attachment = {
  kind: 'image',
  name: 'holiday.png',
  mimeType: 'image/png',
  size: 3,
  isEncrypted: true,
  dimensions: { width: 10, height: 10 },
  duration: null
}

const saveFile = jest.fn()
const organizeFile = jest.fn()
/** The box each picker of Drive was given to show in. */
const boxes: HTMLElement[] = []
const tracked: { name: string; roomId?: string; input?: string }[] = []
// Plain functions: `resetMocks` of the Jest config empties every jest.fn
const mockApp: Record<string, unknown> = {
  scribe: null,
  tracking: {
    trackUiAction: (event: (typeof tracked)[number]) => tracked.push(event)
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
    openAttachment: () =>
      Promise.resolve({ ok: true, data: new Uint8Array([1, 2, 3]) })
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

const withPhoto = aMessage({ id: '$p', text: '', attachment: photo })
const withSecondPhoto = aMessage({ id: '$q', text: '', attachment: photo })

function Menu(): ReactElement {
  const { actionsFor, dialog } = useMessageActions(
    ROOM,
    jest.fn(),
    jest.fn(() => Promise.resolve(undefined)),
    true,
    ROOM
  )
  const actions = actionsFor(withPhoto)
  const second = actionsFor(withSecondPhoto)
  return (
    <>
      {actions.onSaveToDrive && (
        <button type="button" onClick={actions.onSaveToDrive}>
          to drive
        </button>
      )}
      {second.onSaveToDrive && (
        <button type="button" onClick={second.onSaveToDrive}>
          second to drive
        </button>
      )}
      {dialog}
    </>
  )
}

function render(): void {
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
        {withToasts(<Menu />)}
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

/** Saves the photo and waits for the popup. */
async function saved(): Promise<void> {
  if (!screen.queryByRole('button', { name: 'to drive' })) render()
  await click('to drive')
  await screen.findByText('Saved to Drive')
}

beforeEach(() => {
  jest.clearAllMocks()
  tracked.length = 0
  boxes.length = 0
  saveFile.mockResolvedValue({ name: 'holiday.png', fileId: 'saved-1' })
  organizeFile.mockResolvedValue({
    name: 'holiday.png',
    path: '/Projects/holiday.png'
  })
  mockApp.driveFiles = {
    isSignedIn: () => true,
    signIn: () => Promise.resolve(),
    saveFile: (file: unknown) => saveFile(file) as Promise<unknown>,
    organizeFile: (box: HTMLElement, id: string, label: string) => {
      boxes.push(box)
      return organizeFile(id, label) as Promise<unknown>
    }
  }
})
afterEach(() => {
  jest.useRealTimers()
})

describe('the popup after « Save to Drive »', () => {
  it('says « Saved to Drive » with an « Organize » button and a close button', async () => {
    await saved()

    expect(screen.getByRole('button', { name: 'Organize' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy()
  })

  it('goes by itself after a few seconds', async () => {
    jest.useFakeTimers()
    await saved()

    await act(async () => {
      await jest.advanceTimersByTimeAsync(2000)
    })
    expect(screen.queryByText('Saved to Drive')).not.toBeNull()

    await act(async () => {
      await jest.advanceTimersByTimeAsync(10_000)
    })
    await waitFor(() => {
      expect(screen.queryByText('Saved to Drive')).toBeNull()
    })
    expect(organizeFile).not.toHaveBeenCalled()
  })

  it('goes when closed, and the file stays where it was saved', async () => {
    await saved()

    await click('Close')

    await waitFor(() => {
      expect(screen.queryByText('Saved to Drive')).toBeNull()
    })
    expect(organizeFile).not.toHaveBeenCalled()
  })

  it('does not count « Organize » when the popup is closed', async () => {
    await saved()
    await click('Close')
    await waitFor(() => {
      expect(screen.queryByText('Saved to Drive')).toBeNull()
    })

    expect(tracked.map(e => e.name)).not.toContain(
      'attachment_organized_in_drive'
    )
  })

  it('does not count « Organize » when the popup goes by itself', async () => {
    jest.useFakeTimers()
    await saved()
    await act(async () => {
      await jest.advanceTimersByTimeAsync(12_000)
    })
    await waitFor(() => {
      expect(screen.queryByText('Saved to Drive')).toBeNull()
    })

    expect(tracked.map(e => e.name)).not.toContain(
      'attachment_organized_in_drive'
    )
  })
})

describe('« Organize »', () => {
  it('sends attachment_organized_in_drive with the room and the pointer', async () => {
    await saved()

    await click('Organize')

    expect(tracked).toContainEqual({
      name: 'attachment_organized_in_drive',
      roomId: ROOM,
      input: 'pointer'
    })
  })

  it('opens the folder picker for the saved file, with « Save to » on its button', async () => {
    await saved()

    await click('Organize')

    expect(organizeFile).toHaveBeenCalledTimes(1)
    expect(organizeFile).toHaveBeenCalledWith('saved-1', 'Save to')
  })

  it('says the file name and where it went once moved', async () => {
    await saved()

    await click('Organize')

    const toast = await screen.findByText(/moved/i)
    expect(toast.textContent).toContain('holiday.png')
    expect(toast.textContent).toContain('/Projects')
  })

  it('says nothing when the user cancels the picker', async () => {
    organizeFile.mockResolvedValue(null)
    await saved()

    await click('Organize')

    await waitFor(() => {
      expect(organizeFile).toHaveBeenCalled()
    })
    expect(screen.queryByText(/moved/i)).toBeNull()
    expect(screen.queryByText(/could not/i)).toBeNull()
  })

  it('says it could not move the file, which stays where it was saved, when the move fails', async () => {
    organizeFile.mockRejectedValue(new Error('conflict'))
    await saved()

    await click('Organize')

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Could not move the file. It stays where it was saved.'
    )
    expect(screen.queryByText(/moved to/i)).toBeNull()
  })
})

describe('the picker of « Organize » in the dialog of the app', () => {
  /** A move that stays open until the test settles it. */
  function pendingMove(): {
    settle: (moved: { name: string; path: string } | null) => void
    fail: () => void
  } {
    let settle: (moved: { name: string; path: string } | null) => void = () =>
      undefined
    let fail: () => void = () => undefined
    organizeFile.mockReturnValue(
      new Promise((resolve, reject) => {
        settle = resolve
        fail = () => {
          reject(new Error('conflict'))
        }
      })
    )
    return { settle, fail }
  }

  it('shows the picker of Drive inside a dialog, the box Drive draws in', async () => {
    pendingMove()
    await saved()

    await click('Organize')

    const dialog = await screen.findByRole('dialog')
    expect(boxes).toHaveLength(1)
    expect(dialog.contains(boxes[0] ?? null)).toBe(true)
  })

  it('has no dialog before « Organize » is pressed', async () => {
    pendingMove()
    await saved()

    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('leaves the dialog open while the user takes their time', async () => {
    jest.useFakeTimers()
    pendingMove()
    await saved()
    await click('Organize')
    await screen.findByRole('dialog')

    await act(async () => {
      await jest.advanceTimersByTimeAsync(5 * 60_000)
    })

    expect(screen.queryByRole('dialog')).not.toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('closes the dialog and says where the file went once moved', async () => {
    const move = pendingMove()
    await saved()
    await click('Organize')
    await screen.findByRole('dialog')

    await act(async () => {
      move.settle({ name: 'holiday.png', path: '/Projects/holiday.png' })
      await Promise.resolve()
    })

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect((await screen.findByText(/moved/i)).textContent).toContain(
      '/Projects'
    )
  })

  it('closes the dialog, with no message, when the picker is cancelled inside Drive', async () => {
    const move = pendingMove()
    await saved()
    await click('Organize')
    await screen.findByRole('dialog')

    await act(async () => {
      move.settle(null)
      await Promise.resolve()
    })

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(screen.queryByText(/moved/i)).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('cancels when the user closes the dialog with its Close button: nothing moves, nothing is said', async () => {
    pendingMove()
    await saved()
    await click('Organize')
    const dialog = await screen.findByRole('dialog')

    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
      await Promise.resolve()
    })

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(screen.queryByText(/moved/i)).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('cancels when the user presses Escape', async () => {
    pendingMove()
    await saved()
    await click('Organize')
    const dialog = await screen.findByRole('dialog')

    await act(async () => {
      fireEvent.keyDown(dialog, { key: 'Escape', code: 'Escape' })
      await Promise.resolve()
    })

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(screen.queryByText(/moved/i)).toBeNull()
  })

  it('closes the dialog and says the file stays where it was saved when the move fails', async () => {
    const move = pendingMove()
    await saved()
    await click('Organize')
    await screen.findByRole('dialog')

    await act(async () => {
      move.fail()
      await Promise.resolve()
    })

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Could not move the file. It stays where it was saved.'
    )
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('opens a new dialog at the next « Organize », after one was cancelled', async () => {
    pendingMove()
    await saved()
    await click('Organize')
    const first = await screen.findByRole('dialog')
    await act(async () => {
      fireEvent.click(within(first).getByRole('button', { name: 'Close' }))
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })

    await click('second to drive')
    await screen.findByText('Saved to Drive')
    await click('Organize')

    const second = await screen.findByRole('dialog')
    expect(second).not.toBe(first)
    expect(organizeFile).toHaveBeenCalledTimes(2)
  })
})

describe('a save that does not go through', () => {
  it('says it could not save and shows no popup', async () => {
    saveFile.mockRejectedValue(new Error('quota'))
    render()

    await click('to drive')

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Could not save to Twake Drive'
    )
    expect(screen.queryByText('Saved to Drive')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Organize' })).toBeNull()
  })

  it('saves once however many times it is clicked while it saves', async () => {
    let finish: (saved: { name: string; fileId: string | null }) => void = () =>
      undefined
    saveFile.mockReturnValue(
      new Promise(resolve => {
        finish = resolve
      })
    )
    render()

    await act(async () => {
      const button = screen.getByRole('button', { name: 'to drive' })
      fireEvent.click(button)
      fireEvent.click(button)
      fireEvent.click(button)
      await Promise.resolve()
    })
    await act(async () => {
      finish({ name: 'holiday.png', fileId: 'saved-1' })
      await Promise.resolve()
    })

    expect(saveFile).toHaveBeenCalledTimes(1)
    await screen.findByText('Saved to Drive')
  })
})

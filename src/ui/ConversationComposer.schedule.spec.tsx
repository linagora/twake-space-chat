/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { InMemoryScheduledMessages } from '@/test/fakes/InMemoryScheduledMessages'
import {
  ENTRY,
  field,
  menuEntries,
  openSendMenu,
  renderScheduleComposer,
  SILENT
} from '@/test/scheduleComposer'
import {
  aScheduled,
  freezeNow,
  OTHER_ROOM,
  ROOM,
  translate
} from '@/test/scheduling'

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: translate, lang: 'en' })
}))

/** Lets the answers of the fakes reach the screen. */
const settle = (): Promise<void> =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 50))
  })

const SCHEDULED = 'chat.scheduledMessages'

beforeEach(() => {
  freezeNow()
})
afterEach(() => {
  jest.useRealTimers()
})

// Issue #1185: « Schedule message » sits under « Send without sound » (D714),
// in the same conditions, where the homeserver has delayed events (MSC4140)
// and the room is in the clear.
describe('the menu of Send, « Schedule message » (#1185)', () => {
  it('offers it under « Send without sound » in the room composer', async () => {
    renderScheduleComposer()
    openSendMenu()

    const entry = await screen.findByRole('menuitem', { name: ENTRY })

    expect(entry.getAttribute('aria-disabled')).not.toBe('true')
    expect(menuEntries()).toEqual([
      'composer-send-silently',
      'composer-schedule'
    ])
  })

  it('does not offer it on a homeserver without delayed events', async () => {
    renderScheduleComposer({
      server: new InMemoryScheduledMessages({ isSupported: false })
    })
    openSendMenu()
    await settle()

    expect(screen.getByRole('menuitem', { name: SILENT })).toBeTruthy()
    expect(screen.queryByTestId('composer-schedule')).toBeNull()
  })

  it.each([
    [
      'where the room did not ask for it, as in a thread',
      { canSchedule: false }
    ],
    ['with files waiting to be sent', { hasFiles: true }]
  ])('does not offer it %s', async (_name, own) => {
    renderScheduleComposer(own)
    openSendMenu()
    await settle()

    expect(screen.queryByTestId('composer-schedule')).toBeNull()
  })

  it('does not offer it while a correction is being written', async () => {
    renderScheduleComposer({ isEditing: true })
    fireEvent.contextMenu(screen.getByRole('button', { name: 'common.send' }))
    await settle()

    expect(screen.queryByTestId('composer-schedule')).toBeNull()
  })

  it('shows it disabled in an encrypted room, with the reason, and opens nothing', async () => {
    const { server, onSend } = renderScheduleComposer({ isEncrypted: true })
    openSendMenu('a secret')

    const entry = await screen.findByTestId('composer-schedule')
    expect(entry.getAttribute('aria-disabled')).toBe('true')
    expect(entry.textContent).toContain(ENTRY)
    expect(screen.getByText('chat.scheduleEncrypted')).toBeTruthy()
    fireEvent.click(entry)
    await settle()

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(server.scheduled).toEqual([])
    expect(onSend).not.toHaveBeenCalled()
    expect(field().textContent).toBe('a secret')
  })

  it('schedules and sends nothing, and keeps the draft, when the menu is opened then dismissed', async () => {
    const { server, onSend } = renderScheduleComposer()
    openSendMenu()
    await screen.findByRole('menuitem', { name: ENTRY })

    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    await settle()

    expect(server.scheduled).toEqual([])
    expect(onSend).not.toHaveBeenCalled()
    expect(field().textContent).toBe('see you at nine')
  })
})

// The button shows only while the sender has a message scheduled in this
// room; the server says so, nothing kept on the device.
describe('the « Scheduled messages » button of the composer (#1185)', () => {
  const button = (): HTMLElement | null =>
    screen.queryByRole('button', { name: SCHEDULED })

  it('is not there while nothing is scheduled in the room', async () => {
    const server = new InMemoryScheduledMessages()
    server.seed(aScheduled({ roomId: OTHER_ROOM }))
    renderScheduleComposer({ server })
    await waitFor(() => {
      expect(server.listReads).toBeGreaterThan(0)
    })
    await settle()

    expect(button()).toBeNull()
  })

  it('is there, with nothing typed, once the server holds one for the room', async () => {
    const server = new InMemoryScheduledMessages()
    server.seed(aScheduled())
    const { onOpenScheduled } = renderScheduleComposer({ server })

    const found = await screen.findByRole('button', { name: SCHEDULED })
    expect(found.getAttribute('data-testid')).toBe('composer-scheduled')
    fireEvent.click(found)

    expect(onOpenScheduled).toHaveBeenCalledTimes(1)
  })

  it('is not there on a homeserver without delayed events, which is never asked for a list', async () => {
    const server = new InMemoryScheduledMessages({ isSupported: false })
    renderScheduleComposer({ server })
    await settle()

    expect(button()).toBeNull()
    expect(server.listReads).toBe(0)
  })

  it('goes when the server delivered the last one while the room is open', async () => {
    const server = new InMemoryScheduledMessages()
    const id = server.seed(aScheduled())
    const { repository } = renderScheduleComposer({ server })
    await screen.findByRole('button', { name: SCHEDULED })

    // At its time the server sends it: the own message reaches the timeline
    server.deliver(id)
    act(() => {
      repository.notifyChange([{ kind: 'timeline', roomId: ROOM }])
    })

    await waitFor(() => {
      expect(button()).toBeNull()
    })
  })

  it('stays when what arrives in the timeline leaves one scheduled', async () => {
    const server = new InMemoryScheduledMessages()
    const id = server.seed(aScheduled())
    server.seed(aScheduled({ text: 'the next one' }))
    const { repository } = renderScheduleComposer({ server })
    await screen.findByRole('button', { name: SCHEDULED })
    const reads = server.listReads

    server.deliver(id)
    act(() => {
      repository.notifyChange([{ kind: 'timeline', roomId: ROOM }])
    })

    await waitFor(() => {
      expect(server.listReads).toBeGreaterThan(reads)
    })
    expect(button()).not.toBeNull()
  })

  // Encryption turned on after a schedule: the message would go out in the
  // clear, and the button is the only way to the view where it is cancelled
  it('is still there in a room encrypted since, where scheduling another is refused', async () => {
    const server = new InMemoryScheduledMessages({ encryptedRoomIds: [ROOM] })
    server.seed(aScheduled())
    const { onOpenScheduled } = renderScheduleComposer({
      server,
      isEncrypted: true
    })

    fireEvent.click(await screen.findByRole('button', { name: SCHEDULED }))
    expect(onOpenScheduled).toHaveBeenCalledTimes(1)

    openSendMenu('a secret')
    const entry = await screen.findByTestId('composer-schedule')
    expect(entry.getAttribute('aria-disabled')).toBe('true')
  })
})

/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { useState, type ComponentProps, type ReactElement } from 'react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type Message } from '@/domain/message'
import { type Room } from '@/domain/room'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryAssistantPanel } from '@/test/fakes/InMemoryAssistantPanel'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { AssistantPanel } from './AssistantPanel'
import { ChatAppProvider } from './chatAppContext'
import { draftKey, readDraft, saveDraft, setDraftAccount } from './drafts'

/*
 * The pane of Twake Assistant beside a room: it shows the assistant on the
 * messages of the room (or of a thread), says so when it cannot, and puts an
 * answer in the draft of the composer on « Insert ». Props assumed:
 * `roomId`, `threadId` (absent for the room), `onClose`.
 */

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const ME = '@a:localhost'
const ROOM = '!room:twake.app'
const said = (id: string, text: string, who = 'Alice'): Message =>
  aMessage({ id, text, senderName: who })

/**
 * The screen (RoomsScreen) takes the pane away when it asks to close: this
 * parent does the same, so that closing removes the assistant as it does there.
 */
function PaneOnScreen({
  onClose,
  ...props
}: ComponentProps<typeof AssistantPanel>): ReactElement | null {
  const [isOpen, setIsOpen] = useState(true)
  if (!isOpen) return null
  return (
    <AssistantPanel
      {...props}
      onClose={() => {
        setIsOpen(false)
        onClose()
      }}
    />
  )
}

interface Setup {
  assistant: InMemoryAssistantPanel
  analytics: InMemoryAnalytics
  onClose: jest.Mock
  unmount: () => void
}

interface Seed {
  rooms?: readonly Room[]
  messages?: Readonly<Record<string, readonly Message[]>>
  thread?: readonly Message[]
}

function setup(
  seed: Seed = {},
  threadId: string | null = null,
  newSinceId: string | null = null
): Setup {
  const repository = new InMemoryChatRepository({
    rooms: seed.rooms ?? [aRoom({ id: ROOM, name: 'General' })],
    messages: seed.messages ?? { [ROOM]: [said('$1', 'Lunch at noon?')] },
    infos: [ROOM].map(roomId => ({
      roomId,
      name: 'General',
      avatarUrl: null,
      memberCount: 2,
      description: null,
      shareAlias: null,
      notificationLevel: 'all' as const
    }))
  })
  if (seed.thread) repository.seedThread('$root', [...seed.thread])
  const assistant = new InMemoryAssistantPanel()
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics,
    assistantPanel: assistant
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  })
  const onClose = jest.fn()
  const tree = (roomId: string, thread: string | null): ReactElement => (
    <QueryClientProvider client={client}>
      <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
        {withToasts(
          <PaneOnScreen
            roomId={roomId}
            threadId={thread}
            newSinceId={newSinceId}
            onClose={onClose}
          />
        )}
      </ChatAppProvider>
    </QueryClientProvider>
  )
  const view = renderWithTheme(tree(ROOM, threadId))
  return {
    assistant,
    analytics,
    onClose,
    unmount: view.unmount
  }
}

/** The assistant has been given the messages. */
const shown = async (assistant: InMemoryAssistantPanel): Promise<void> => {
  await waitFor(() => {
    expect(assistant.shown.length).toBeGreaterThan(0)
  })
}

beforeEach(() => {
  setDraftAccount(ME)
})

describe('the pane of the assistant', () => {
  it('shows a loading state until the assistant is ready, then the assistant', async () => {
    const { assistant } = setup()
    expect(screen.getByTestId('assistant-panel')).not.toBeNull()
    expect(screen.getByTestId('assistant-panel-loading')).not.toBeNull()

    await shown(assistant)
    expect(screen.queryByTestId('assistant-panel-loading')).not.toBeNull()
    act(() => {
      assistant.ready()
    })

    await waitFor(() => {
      expect(screen.queryByTestId('assistant-panel-loading')).toBeNull()
    })
    expect(screen.queryByTestId('assistant-panel-failed')).toBeNull()
    // The assistant lives inside the pane
    expect(
      screen
        .getByTestId('assistant-panel')
        .contains(assistant.shown[0]?.container ?? null)
    ).toBe(true)
  })

  it('gives the assistant the messages of the room', async () => {
    const { assistant } = setup({
      messages: {
        [ROOM]: [said('$1', 'Lunch at noon?'), said('$2', 'Fine', 'Bob')]
      }
    })

    await shown(assistant)

    const { content, suggestions } = assistant.shown[0]?.context ?? {
      content: '',
      suggestions: []
    }
    expect(content).toContain('Lunch at noon?')
    expect(content).toContain('Bob')
    // Summarise the conversation, decisions and tasks: in the words of the
    // user, never an empty chip
    expect(suggestions.length).toBeGreaterThanOrEqual(2)
    for (const chip of suggestions) expect(chip.message.trim()).not.toBe('')
    expect(new Set(suggestions.map(chip => chip.message)).size).toBe(
      suggestions.length
    )
  })

  it('offers to summarise the new messages when there are some, under the line where they start', async () => {
    const { assistant } = setup(
      {
        messages: {
          [ROOM]: [said('$1', 'Read before'), said('$2', 'Not read yet')]
        }
      },
      null,
      '$2'
    )

    await shown(assistant)

    expect(assistant.shown[0]?.context.suggestions).toHaveLength(3)
    const content = assistant.shown[0]?.context.content ?? ''
    expect(content.indexOf('Read before')).toBeLessThan(
      content.indexOf('Not read yet')
    )
  })

  it('has no chip for the new messages when there are none', async () => {
    const { assistant } = setup()
    await shown(assistant)

    expect(assistant.shown[0]?.context.suggestions).toHaveLength(2)
  })

  it('gives the assistant the messages of a thread alone', async () => {
    const { assistant } = setup(
      {
        messages: { [ROOM]: [said('$1', 'Main talk')] },
        thread: [said('$root', 'Plan the trip'), said('$r1', 'By train?')]
      },
      '$root'
    )

    await shown(assistant)

    const content = assistant.shown[0]?.context.content ?? ''
    expect(content).toContain('Plan the trip')
    expect(content).toContain('By train?')
    expect(content).not.toContain('Main talk')
  })
})

describe('« Insert » under an answer', () => {
  it('adds it to the draft of the room, under what was already typed', async () => {
    const { assistant } = setup()
    saveDraft(draftKey(ROOM), 'Thanks for waiting')
    await shown(assistant)

    act(() => {
      assistant.insert('- Lunch at noon')
    })

    const draft = readDraft(draftKey(ROOM))
    expect(draft).toContain('Thanks for waiting')
    expect(draft).toContain('- Lunch at noon')
    expect(draft.indexOf('Thanks')).toBeLessThan(draft.indexOf('Lunch'))
  })

  it('keeps the pane open and takes another answer', async () => {
    const { assistant, onClose } = setup()
    await shown(assistant)

    act(() => {
      assistant.insert('First')
      assistant.insert('Second')
    })

    const draft = readDraft(draftKey(ROOM))
    expect(draft).toContain('First')
    expect(draft).toContain('Second')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('adds an answer about a thread to the draft of that thread, not to the one of the room', async () => {
    const { assistant } = setup(
      { thread: [said('$root', 'Plan the trip'), said('$r1', 'By train?')] },
      '$root'
    )
    saveDraft(draftKey(ROOM), 'Room draft')
    await shown(assistant)

    act(() => {
      assistant.insert('Trip summary')
    })

    expect(readDraft(draftKey(ROOM, '$root'))).toContain('Trip summary')
    expect(readDraft(draftKey(ROOM))).toBe('Room draft')
  })

  it('never sends the answer anywhere but the draft', async () => {
    const { assistant, analytics } = setup()
    await shown(assistant)

    act(() => {
      assistant.insert('The budget is 4200 euros')
    })

    expect(JSON.stringify(analytics.events)).not.toContain('4200')
  })
})

describe('when the assistant cannot show', () => {
  it('says so in the pane, with a way to try again', async () => {
    const { assistant } = setup()
    await shown(assistant)

    act(() => {
      assistant.fail('not_ready')
    })

    expect(await screen.findByTestId('assistant-panel-failed')).not.toBeNull()
    expect(screen.queryByTestId('assistant-panel-loading')).toBeNull()
    expect(screen.getByTestId('assistant-panel-retry')).not.toBeNull()
    // The user may still leave
    expect(screen.getByTestId('assistant-panel-close')).not.toBeNull()
  })

  it('shows it again on « Retry »', async () => {
    const { assistant } = setup()
    await shown(assistant)
    act(() => {
      assistant.fail('not_ready')
    })

    fireEvent.click(await screen.findByTestId('assistant-panel-retry'))

    await waitFor(() => {
      expect(assistant.shown).toHaveLength(2)
    })
    expect(screen.queryByTestId('assistant-panel-failed')).toBeNull()
    act(() => {
      assistant.ready()
    })
    await waitFor(() => {
      expect(screen.queryByTestId('assistant-panel-loading')).toBeNull()
    })
  })

  it('does not show the address of the workplace in the pane', async () => {
    const { assistant } = setup()
    await shown(assistant)

    act(() => {
      assistant.fail('https://alice.twake.app answered 500')
    })

    await screen.findByTestId('assistant-panel-failed')
    expect(document.body.textContent).not.toContain('twake.app')
  })
})

describe('closing the pane', () => {
  it('closes on the button of the pane, which removes the assistant', async () => {
    const { assistant, onClose } = setup()
    await shown(assistant)

    fireEvent.click(screen.getByTestId('assistant-panel-close'))

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(assistant.shown[0]?.signal.aborted).toBe(true)
  })

  it('closes when the user closes the assistant from its own header', async () => {
    const { assistant, onClose } = setup()
    await shown(assistant)

    act(() => {
      assistant.closeByUser()
    })

    await waitFor(() => {
      expect(onClose).toHaveBeenCalled()
    })
    expect(screen.queryByTestId('assistant-panel-failed')).toBeNull()
  })

  it('sends nothing and shows no error when closed while it loads', async () => {
    const { assistant, analytics, onClose, unmount } = setup()
    // Closed before the messages were read
    fireEvent.click(screen.getByTestId('assistant-panel-close'))
    expect(onClose).toHaveBeenCalledTimes(1)

    unmount()
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 20))
    })

    expect(
      assistant.shown.length === 0 || assistant.shown[0]?.signal.aborted
    ).toBe(true)
    expect(screen.queryByTestId('assistant-panel-failed')).toBeNull()
    expect(
      analytics.events.filter(event => event.name === 'assistant_panel_failed')
    ).toEqual([])
  })

  it('shows no error when the assistant fails after the pane was closed', async () => {
    const { assistant, analytics, unmount } = setup()
    await shown(assistant)

    unmount()
    assistant.fail('not_ready')
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 20))
    })

    expect(
      analytics.events.filter(event => event.name === 'assistant_panel_failed')
    ).toEqual([])
  })

  // The screen shows one pane per room and thread, and takes it away when
  // the room changes (e2e: the assistant closes when the user goes to another
  // room): what the assistant was given stops with it
  it('removes the assistant, and what it was given, when the pane goes away', async () => {
    const { assistant, unmount } = setup()
    await shown(assistant)

    unmount()

    expect(assistant.shown[0]?.signal.aborted).toBe(true)
  })
})

describe('where the assistant is never shown', () => {
  it.each([
    ['an encrypted room', { isEncrypted: true }],
    ['a space', { isSpace: true }]
  ])('sends nothing of %s', async (_name, room) => {
    const { assistant } = setup({
      rooms: [aRoom({ id: ROOM, ...room })],
      messages: { [ROOM]: [said('$1', 'Secret plans')] }
    })
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 50))
    })

    expect(assistant.shown).toEqual([])
    expect(document.body.textContent).not.toContain('Secret plans')
  })
})

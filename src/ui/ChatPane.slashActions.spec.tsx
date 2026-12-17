/** @jest-environment jsdom */
// « / » in the composer of a room also offers the app actions (Clément,
// 2026-12-09), each only where its other entry point is offered, and runs the
// same action: « Schedule a meeting » (the « + », Calendar), « Associate a
// meeting » (the meetings of the room info), « Create a task » (the form of
// Twake Tasks, with TWAKE_TASKS_URL, an empty draft), « Create a task with the
// assistant » (an assistant, and a text typed besides the « /query »: the
// assistant is asked for a task of it, as from the menu of a message, the user
// as the author; the composer is cleared as after a send and the user goes to
// the assistant room).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from '@testing-library/react'

import { TwakeMuiThemeProvider } from '@linagora/twake-mui'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { ACCESSIBLE_THEME } from '@/app/theme'
import { type MyBot } from '@/domain/bot'
import { type RoomInfo } from '@/domain/message'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryBotProvisioning } from '@/test/fakes/InMemoryBotProvisioning'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryMeetingScheduler } from '@/test/fakes/InMemoryMeetingScheduler'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { InMemoryTaskCreator } from '@/test/fakes/InMemoryTaskCreator'
import { chatPorts } from '@/test/fakes/chatPorts'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import { withToasts } from '@/test/withToasts'

import { ChatPane } from './ChatPane'
import { ChatAppProvider } from './chatAppContext'

const navigate = jest.fn()
// react-router ships as ES modules only
jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/', search: '', state: null, key: 'k' }),
  useNavigate: () => navigate,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useMatch: () => null,
  useParams: () => ({}),
  useNavigationType: () => 'POP',
  NavigationType: { Replace: 'REPLACE', Pop: 'POP', Push: 'PUSH' }
}))

const ME = '@me:twake.test'
const BOT: MyBot = {
  userId: '@bot_me:twake.test',
  deviceId: 'BOT',
  masterKey: 'K'
}
const ROOM = '!room:twake.test'
const TASKS = 'https://tasks.twake.test'
const CALENDAR = 'https://twake.test/calendar'
const CREATE = 'Create task'
const WITH_ASSISTANT = 'Create a task with the assistant'

const info: RoomInfo = {
  roomId: ROOM,
  name: 'General',
  avatarUrl: null,
  memberCount: 2,
  description: null,
  shareAlias: null,
  notificationLevel: 'all'
}

interface Seed {
  /** TWAKE_TASKS_URL; absent: unset. */
  tasksUrl?: string
  /** The assistant of the user; absent: none. */
  bot?: MyBot
  /** The Calendar of the deployment and its form in Chat; absent: none. */
  calendar?: boolean
  /** The user may change the meetings of the room; default: yes. */
  canChangeMeetings?: boolean
  isEmbedded?: boolean
}

function renderPane(seed: Seed = {}): {
  repository: InMemoryChatRepository
  analytics: InMemoryAnalytics
  creator: InMemoryTaskCreator
  scheduler: InMemoryMeetingScheduler
} {
  stubMediaBrowser()
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM, name: 'General' })],
    infos: [info],
    messages: { [ROOM]: [aMessage({ id: '$m', text: 'Hello' })] }
  })
  repository.syncState = 'ready'
  repository.canChangeMeetings = seed.canChangeMeetings ?? true
  // Who may not change the meetings has no right on the levels either (D905)
  repository.mayChangePowerLevels = seed.canChangeMeetings ?? true
  const analytics = new InMemoryAnalytics()
  const creator = new InMemoryTaskCreator()
  const scheduler = new InMemoryMeetingScheduler()
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(ME),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics,
    taskCreator: creator,
    ...(seed.calendar ? { meetingScheduler: scheduler } : {}),
    ...(seed.bot && { botProvisioning: new InMemoryBotProvisioning(seed.bot) })
  })
  if (seed.isEmbedded) {
    window.history.pushState({}, '', `/embed/rooms/${ROOM}`)
  }
  render(
    <TwakeMuiThemeProvider themeOptions={ACCESSIBLE_THEME}>
      <I18nProvider lang="en">
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <ChatAppProvider
            value={{
              app,
              accountKey: ME,
              userId: ME,
              ...(seed.tasksUrl && { twakeTasksUrl: seed.tasksUrl }),
              twakeCalendarUrl: seed.calendar ? CALENDAR : null
            }}
          >
            {withToasts(
              <ChatPane
                roomId={ROOM}
                isInfoOpen={false}
                onToggleInfo={() => undefined}
                onSearch={() => undefined}
                onOpenThread={() => undefined}
                onOpenProfile={() => undefined}
                focusEventId={null}
                isListFolded={false}
                onToggleList={() => undefined}
                isEmbedded={seed.isEmbedded ?? false}
              />
            )}
          </ChatAppProvider>
        </QueryClientProvider>
      </I18nProvider>
    </TwakeMuiThemeProvider>
  )
  return { repository, analytics, creator, scheduler }
}

/** Lets the reads of the pane (the assistant, the rights of the room) come. */
const settle = (): Promise<void> =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 50))
  })

const field = (): Promise<HTMLElement> =>
  screen.findByRole('textbox', { name: 'Message' })

/** Types `value` in the composer, the caret at its end. */
async function typeInto(value: string): Promise<HTMLElement> {
  const input = await field()
  await settle()
  act(() => {
    input.focus()
  })
  input.textContent = value
  const node = input.firstChild ?? input
  document
    .getSelection()
    ?.setBaseAndExtent(node, value.length, node, value.length)
  fireEvent.input(input)
  return input
}

/** The labels offered after « / », without their group label. */
const offered = (): string[] =>
  screen
    .queryAllByRole('option')
    .map(each => each.textContent.replace(/(Formatting|Actions)$/, ''))

const option = (name: string): HTMLElement =>
  within(screen.getByRole('listbox')).getByRole('option', {
    name: new RegExp(`^${name}`)
  })

describe('« / » offers the app actions in a room', () => {
  beforeEach(() => {
    navigate.mockClear()
    Element.prototype.scrollIntoView = () => undefined
  })
  afterEach(() => {
    window.history.pushState({}, '', '/')
  })

  describe('which actions are listed', () => {
    it('lists, after the formats, the file of the computer, and nothing of Tasks, Calendar or the assistant, in a room without them', async () => {
      renderPane()
      await typeInto('/')

      expect(offered()).toEqual([
        'Code block',
        'Quote',
        'Bulleted list',
        'Numbered list',
        'Upload from device'
      ])
    })

    it('lists « Create task » with TWAKE_TASKS_URL', async () => {
      renderPane({ tasksUrl: TASKS })
      await typeInto('/')

      expect(offered()).toContain(CREATE)
      expect(offered()).not.toContain(WITH_ASSISTANT)
    })

    it('lists « Schedule a meeting » and « Associate a meeting » where Calendar shows in Chat and the user may change the meetings', async () => {
      renderPane({ calendar: true })
      await typeInto('/')
      await settle()

      expect(offered()).toEqual(
        expect.arrayContaining(['Schedule a meeting', 'Associate a meeting'])
      )
    })

    it('does not list « Associate a meeting » to who may not change the meetings of the room, as its info does not', async () => {
      renderPane({ calendar: true, canChangeMeetings: false })
      await typeInto('/')
      await settle()

      expect(offered()).toContain('Schedule a meeting')
      expect(offered()).not.toContain('Associate a meeting')
    })

    it('lists no meeting action without Calendar', async () => {
      renderPane()
      await typeInto('/')
      await settle()

      expect(offered()).not.toContain('Schedule a meeting')
      expect(offered()).not.toContain('Associate a meeting')
    })

    it('lists none of them inside a code block', async () => {
      renderPane({ tasksUrl: TASKS, calendar: true })
      await typeInto('```\n/')

      expect(screen.queryByRole('listbox')).toBeNull()
    })
  })

  describe('« Create a task with the assistant »', () => {
    it('is listed with an assistant and a text typed besides the « /query »', async () => {
      renderPane({ bot: BOT })
      await typeInto('Call the plumber\n/')
      await settle()

      expect(offered()).toContain(WITH_ASSISTANT)
    })

    it('is not listed while the composer holds the « /query » alone', async () => {
      renderPane({ bot: BOT })
      await typeInto('/')
      await settle()

      expect(offered()).not.toContain(WITH_ASSISTANT)
    })

    it('is not listed without an assistant', async () => {
      renderPane({ tasksUrl: TASKS })
      await typeInto('Call the plumber\n/')
      await settle()

      expect(offered()).not.toContain(WITH_ASSISTANT)
    })

    it('is not listed inside Twake Space, which has its own assistant panel (D164)', async () => {
      renderPane({ bot: BOT, isEmbedded: true })
      await typeInto('Call the plumber\n/')
      await settle()

      expect(offered()).not.toContain(WITH_ASSISTANT)
    })

    it('asks the assistant for a task of the text, with the user as its author, then clears the composer and goes to the assistant room', async () => {
      const { repository, creator } = renderPane({ bot: BOT, tasksUrl: TASKS })
      const input = await typeInto('Call the plumber\n/cre')
      await settle()

      fireEvent.click(option(WITH_ASSISTANT))

      await waitFor(() => {
        expect(repository.sentMessages).toHaveLength(1)
      })
      const sent = repository.sentMessages[0]?.text ?? ''
      expect(sent).toContain('Create a task from this message.')
      expect(sent).toContain(`(${ME})`)
      expect(sent).toContain('> Call the plumber')
      expect(sent).not.toContain('/cre')
      expect(creator.asked).toEqual([])
      expect(input.textContent).toBe('')
      await waitFor(() => {
        expect(navigate).toHaveBeenCalledWith(
          expect.stringMatching(/^\/rooms\//)
        )
      })
    })
  })

  describe('« Create task »', () => {
    it('opens the form of Tasks with an empty draft, « /query » taken out and the rest of the text kept', async () => {
      const { creator, repository, analytics } = renderPane({
        tasksUrl: TASKS
      })
      const input = await typeInto('Remember\n/cre')

      fireEvent.click(option(CREATE))

      await screen.findByRole('dialog', { name: 'Create a task' })
      await waitFor(() => {
        expect(creator.asked).toHaveLength(1)
      })
      expect(creator.asked[0]?.draft).toEqual({ title: '', description: '' })
      expect(input.textContent).toBe('Remember\n')
      expect(repository.sentMessages).toEqual([])
      expect(
        analytics.events.filter(event => event.name === 'task_form_opened')
      ).toHaveLength(1)
    })

    it('sends the title and the link of the task to the room once saved (updates D837, D931)', async () => {
      const { creator, repository } = renderPane({ tasksUrl: TASKS })
      await typeInto('/cre')
      fireEvent.click(option(CREATE))
      await waitFor(() => {
        expect(creator.asked).toHaveLength(1)
      })
      const url = `${TASKS}/boards/b1?task=CHAT-12`

      await act(async () => {
        creator.ready()
        creator.save({ id: 't1', key: 'CHAT-12', title: 'Fix login', url })
        await Promise.resolve()
      })

      await waitFor(() => {
        expect(repository.sentMessages).toHaveLength(1)
      })
      expect(repository.sentMessages[0]?.text).toBe(`Fix login\n${url}`)
    })

    it('is picked from the keyboard', async () => {
      const { creator } = renderPane({ tasksUrl: TASKS })
      const input = await typeInto('/cre')

      fireEvent.keyDown(input, { key: 'Enter' })

      await waitFor(() => {
        expect(creator.asked).toHaveLength(1)
      })
    })
  })

  describe('the meeting actions', () => {
    it('« Schedule a meeting » opens the form of Calendar in its dialog, as the « + » does', async () => {
      const { scheduler } = renderPane({ calendar: true })
      const input = await typeInto('/sch')
      await settle()

      fireEvent.click(option('Schedule a meeting'))

      await screen.findByRole('dialog', { name: 'Schedule a meeting' })
      await waitFor(() => {
        expect(scheduler.scheduled).toHaveLength(1)
      })
      expect(input.textContent).toBe('')
    })

    it('« Associate a meeting » opens the menu « Pick from my calendar » / « New meeting » of the room info', async () => {
      renderPane({ calendar: true })
      const input = await typeInto('/ass')
      await settle()

      fireEvent.click(option('Associate a meeting'))

      const menu = await screen.findByRole('menu')
      expect(
        within(menu).getByRole('menuitem', { name: 'Pick from my calendar' })
      ).toBeTruthy()
      expect(
        within(menu).getByRole('menuitem', { name: 'New meeting' })
      ).toBeTruthy()
      expect(input.textContent).toBe('')
    })
  })
})

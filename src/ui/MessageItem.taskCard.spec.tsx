/** @jest-environment jsdom */
// A link to a task of Twake Tasks in a message (`<TWAKE_TASKS_URL>/boards/
// <boardId>?task=<key>`) shows a card under the text: the title, the status,
// whether it is done, who it is assigned to and when it is due; a click opens
// the task in a new tab. The card is live: the task is read when the message
// is shown, by the reader's own browser with their Twake SSO token, never
// kept in the event. A message is written by anyone: only the links on the
// origin of Tasks are read, three cards at most. Failure, no access, no Tasks
// or no SSO: no card, the link stays a plain link.
import { act, screen, waitFor, within } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { type SupportedLanguage } from '@/app/languages'
import { type TaskSummary } from '@/application/ports/TaskReader'
import { type Message } from '@/domain/message'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryTaskReader } from '@/test/fakes/InMemoryTaskReader'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'
import { withToasts } from '@/test/withToasts'

import { MessageItem } from './MessageItem'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))

const ROOM = '!r'
const TASKS = 'https://tasks.twake.test'
const linkOf = (boardId: string, key: string): string =>
  `${TASKS}/boards/${boardId}?task=${key}`

const TASK: TaskSummary = {
  key: 'CHAT-12',
  title: 'Fix the login',
  status: 'In progress',
  done: false,
  assignees: [{ displayName: 'Alice Martin' }, { displayName: 'Bob Durand' }],
  dueDate: '2026-12-24'
}

interface Seed {
  text?: string
  tasks?: Record<string, TaskSummary>
  tasksUrl?: string | null
  encrypted?: boolean
  lang?: SupportedLanguage
  reader?: InMemoryTaskReader | null
  messages?: Message[]
}

function renderMessage({
  text = `Please look at ${linkOf('b1', 'CHAT-12')}`,
  tasks = { 'b1/CHAT-12': TASK },
  tasksUrl = TASKS,
  encrypted = false,
  lang = 'en',
  reader = new InMemoryTaskReader(tasks),
  messages
}: Seed = {}): {
  reader: InMemoryTaskReader | null
  repository: InMemoryChatRepository
} {
  const shown = messages ?? [aMessage({ id: '$m', senderName: 'Bob', text })]
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM, isEncrypted: encrypted })],
    messages: { [ROOM]: shown }
  })
  // What Tasks says of its pages, had the link been previewed
  for (const href of [linkOf('b1', 'CHAT-12'), linkOf('b1', 'A-1')])
    repository.linkPreviews.set(href, {
      title: 'Twake Tasks',
      description: null,
      siteName: null,
      imageMxc: null,
      imageWidth: null,
      imageHeight: null
    })
  renderInChatApp(
    <I18nProvider lang={lang}>
      {withToasts(
        <>
          {shown.map(message => (
            <MessageItem
              key={message.id}
              roomId={ROOM}
              message={message}
              isFirstOfGroup
              isLastOfGroup
            />
          ))}
        </>
      )}
    </I18nProvider>,
    repository,
    undefined,
    { twakeTasksUrl: tasksUrl },
    reader ? { taskReader: reader } : {}
  )
  return { reader, repository }
}

const cards = (): HTMLElement[] => screen.queryAllByTestId('task-card')
const card = (): Promise<HTMLElement> => screen.findByTestId('task-card')
const settle = (): Promise<void> =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 50))
  })

beforeEach(() => {
  stubMediaBrowser()
})

describe('a link to a task of Twake Tasks in the conversation', () => {
  it('shows the task under the text: title, status, assignees and due date', async () => {
    renderMessage()

    const shown = await card()
    expect(within(shown).getByText('Fix the login')).toBeTruthy()
    expect(within(shown).getByText('In progress')).toBeTruthy()
    expect(within(shown).getByText(/Alice Martin/)).toBeTruthy()
    expect(within(shown).getByText(/Bob Durand/)).toBeTruthy()
    expect(within(shown).getByText(/Dec(ember)? 24/)).toBeTruthy()
    // Under the text, which stays, as the other clients read it
    expect(screen.getByText(/Please look at/)).toBeTruthy()
  })

  it('says a task is done only when it is', async () => {
    renderMessage({
      tasks: { 'b1/CHAT-12': { ...TASK, status: 'Review', done: true } }
    })

    expect(within(await card()).getByText('Completed')).toBeTruthy()
  })

  it('does not say a task that is open is done', async () => {
    renderMessage()

    expect(within(await card()).queryByText('Completed')).toBeNull()
  })

  it('shows the due date in the language of the reader', async () => {
    renderMessage({ lang: 'fr' })

    expect(within(await card()).getByText(/24 déc/)).toBeTruthy()
  })

  it('shows a task that is in no column, without a status', async () => {
    renderMessage({ tasks: { 'b1/CHAT-12': { ...TASK, status: null } } })

    const shown = await card()
    expect(within(shown).getByText('Fix the login')).toBeTruthy()
    expect(within(shown).queryByText('In progress')).toBeNull()
  })

  it('shows a task nobody is assigned to, and without a date', async () => {
    renderMessage({
      tasks: { 'b1/CHAT-12': { ...TASK, assignees: [], dueDate: null } }
    })

    const shown = await card()
    expect(within(shown).getByText('Fix the login')).toBeTruthy()
    expect(within(shown).queryByText(/Dec(ember)? 24/)).toBeNull()
  })

  it('opens the task in a new tab, by the link of the message', async () => {
    renderMessage()

    const link = within(await card()).getByRole('link', {
      name: /Fix the login/
    })
    expect(link.getAttribute('href')).toBe(linkOf('b1', 'CHAT-12'))
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toContain('noopener')
  })

  it('reads the task by its board and its key, once the message is shown', async () => {
    const { reader } = renderMessage()

    await card()
    expect(reader?.asked).toEqual([{ boardId: 'b1', key: 'CHAT-12' }])
  })

  it('shows the text at once, before the task is read', async () => {
    const reader = new InMemoryTaskReader({ 'b1/CHAT-12': TASK })
    let release: () => void = () => undefined
    const gate = new Promise<void>(resolve => {
      release = resolve
    })
    const read = reader.readTask.bind(reader)
    reader.readTask = async ref => {
      await gate
      return read(ref)
    }

    renderMessage({ reader })

    expect(screen.getByText(/Please look at/)).toBeTruthy()
    expect(cards()).toHaveLength(0)
    release()
    expect(await card()).toBeTruthy()
  })

  it('asks Tasks once for the same task shown in two messages', async () => {
    const { reader } = renderMessage({
      messages: [
        aMessage({ id: '$1', text: `First ${linkOf('b1', 'CHAT-12')}` }),
        aMessage({ id: '$2', text: `Again ${linkOf('b1', 'CHAT-12')}` })
      ]
    })

    await waitFor(() => {
      expect(cards()).toHaveLength(2)
    })
    expect(reader?.asked).toHaveLength(1)
  })

  it('shows no preview of the link: the card is its preview', async () => {
    const { repository } = renderMessage()
    const preview = jest.spyOn(repository, 'fetchLinkPreview')

    await card()
    await settle()
    expect(screen.queryByTestId('link-preview')).toBeNull()
    expect(preview).not.toHaveBeenCalledWith(ROOM, linkOf('b1', 'CHAT-12'))
  })
})

describe('what the card never does', () => {
  it('shows the card in an encrypted room too, asking the homeserver nothing', async () => {
    const { reader, repository } = renderMessage({ encrypted: true })
    const preview = jest.spyOn(repository, 'fetchLinkPreview')

    expect(within(await card()).getByText('Fix the login')).toBeTruthy()
    await settle()
    // D211: the link is for the reader's browser and Tasks alone
    expect(preview).not.toHaveBeenCalled()
    expect(screen.queryByTestId('link-preview')).toBeNull()
    expect(reader?.asked).toHaveLength(1)
  })

  it('leaves the link a plain link when the task is not found or not visible', async () => {
    renderMessage({ tasks: {} })

    await waitFor(() => {
      expect(screen.getByText(/Please look at/)).toBeTruthy()
    })
    await settle()
    expect(cards()).toHaveLength(0)
    expect(
      screen.getByRole('link', { name: linkOf('b1', 'CHAT-12') })
    ).toBeTruthy()
  })

  it('leaves the link a plain link when Tasks cannot be read', async () => {
    const reader = new InMemoryTaskReader({ 'b1/CHAT-12': TASK })
    reader.fails = true
    renderMessage({ reader })

    await waitFor(() => {
      expect(reader.asked.length).toBeGreaterThan(0)
    })
    await settle()
    expect(cards()).toHaveLength(0)
    expect(screen.getByText(/Please look at/)).toBeTruthy()
  })

  it('asks nothing and shows no card without the address of Tasks', async () => {
    const { reader } = renderMessage({ tasksUrl: null })

    await settle()
    expect(cards()).toHaveLength(0)
    expect(reader?.asked).toEqual([])
  })

  it('shows no card without a reader of Tasks (no Twake SSO)', async () => {
    renderMessage({ reader: null })

    await settle()
    expect(cards()).toHaveLength(0)
    expect(screen.getByText(/Please look at/)).toBeTruthy()
  })

  it.each([
    ['another site', 'https://example.org/boards/b1?task=CHAT-12'],
    [
      'a host that only starts like Tasks',
      'https://tasks.twake.test.evil.test/boards/b1?task=CHAT-12'
    ],
    ['a link to Tasks that is no task', `${TASKS}/boards/b1`]
  ])('reads nothing for %s', async (_, url) => {
    const { reader } = renderMessage({ text: `See ${url}` })

    await settle()
    expect(cards()).toHaveLength(0)
    expect(reader?.asked).toEqual([])
  })

  it('shows no card in a message without a link', async () => {
    renderMessage({ text: 'Nothing to see' })

    await settle()
    expect(cards()).toHaveLength(0)
  })
})

describe('several links to tasks in one message', () => {
  const tasks = Object.fromEntries(
    ['A-1', 'A-2', 'A-3', 'A-4'].map(key => [
      `b1/${key}`,
      { ...TASK, key, title: `Task ${key}` }
    ])
  )

  it('shows one card for each, in the order of the text', async () => {
    renderMessage({
      tasks,
      text: `${linkOf('b1', 'A-2')} then ${linkOf('b1', 'A-1')}`
    })

    await waitFor(() => {
      expect(cards()).toHaveLength(2)
    })
    expect(
      cards().map(shown => within(shown).getByText(/Task A-\d/).textContent)
    ).toEqual(['Task A-2', 'Task A-1'])
  })

  it('shows at most three cards, and reads no more than three tasks', async () => {
    const { reader } = renderMessage({
      tasks,
      text: ['A-1', 'A-2', 'A-3', 'A-4']
        .map(key => linkOf('b1', key))
        .join('\n')
    })

    await waitFor(() => {
      expect(cards()).toHaveLength(3)
    })
    await settle()
    expect(cards()).toHaveLength(3)
    expect(reader?.asked.map(({ key }) => key).sort()).toEqual([
      'A-1',
      'A-2',
      'A-3'
    ])
  })

  it('shows one card for a link written twice', async () => {
    renderMessage({
      tasks,
      text: `${linkOf('b1', 'A-1')} and ${linkOf('b1', 'A-1')}`
    })

    await card()
    await settle()
    expect(cards()).toHaveLength(1)
  })

  it('shows the cards of the tasks found, and none for the one that is not', async () => {
    renderMessage({
      tasks: { 'b1/A-1': { ...TASK, key: 'A-1', title: 'Task A-1' } },
      text: `${linkOf('b1', 'A-1')} ${linkOf('b1', 'GONE-9')}`
    })

    await card()
    await settle()
    expect(cards()).toHaveLength(1)
  })
})

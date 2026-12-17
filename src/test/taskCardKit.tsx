import { act, fireEvent, screen, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { I18nProvider } from '@/app/i18n'
import { type SupportedLanguage } from '@/app/languages'
import { type TaskOptions } from '@/application/ports/TaskEditor'
import { type TaskSummary } from '@/application/ports/TaskReader'
import { type Message } from '@/domain/message'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryTaskEditor } from '@/test/fakes/InMemoryTaskEditor'
import { InMemoryTaskReader } from '@/test/fakes/InMemoryTaskReader'
import { renderInChatApp } from '@/test/renderInChatApp'
import { withToasts } from '@/test/withToasts'
import { MessageItem } from '@/ui/MessageItem'

export const ROOM = '!r'
export const TASKS = 'https://tasks.twake.test'
export const linkOf = (boardId: string, key: string): string =>
  `${TASKS}/boards/${boardId}?task=${key}`

export const TASK: TaskSummary = {
  key: 'CHAT-12',
  title: 'Fix the login',
  status: 'In progress',
  done: false,
  assignees: [
    { displayName: 'Alice Martin', userId: 'u-alice' },
    { displayName: 'Bob Durand', userId: 'u-bob' }
  ],
  dueDate: '2026-12-24',
  id: 't-12',
  sectionId: 's-progress',
  estimate: 3,
  canEdit: true,
  canMove: true
}

export const OPTIONS: TaskOptions = {
  sections: [
    { id: 's-todo', name: 'To do' },
    { id: 's-progress', name: 'In progress' },
    { id: 's-review', name: 'Review' }
  ],
  members: [
    { userId: 'u-alice', displayName: 'Alice Martin' },
    { userId: 'u-bob', displayName: 'Bob Durand' },
    { userId: 'u-carol', displayName: 'Carol Petit' }
  ]
}
export interface Seed {
  text?: string
  tasks?: Record<string, TaskSummary>
  tasksUrl?: string | null
  encrypted?: boolean
  lang?: SupportedLanguage
  reader?: InMemoryTaskReader | null
  messages?: Message[]
  editor?: InMemoryTaskEditor | null
  onPageKeyDown?: () => void
}

export function renderMessage({
  text = `Please look at ${linkOf('b1', 'CHAT-12')}`,
  tasks = { 'b1/CHAT-12': TASK },
  tasksUrl = TASKS,
  encrypted = false,
  lang = 'en',
  reader = new InMemoryTaskReader(tasks),
  messages,
  editor = new InMemoryTaskEditor({ b1: OPTIONS }, reader ?? undefined),
  onPageKeyDown
}: Seed = {}): {
  reader: InMemoryTaskReader | null
  repository: InMemoryChatRepository
  editor: InMemoryTaskEditor | null
  analytics: InMemoryAnalytics
} {
  const analytics = new InMemoryAnalytics()
  const shown = messages ?? [aMessage({ id: '$m', senderName: 'Bob', text })]
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM, isEncrypted: encrypted })],
    messages: { [ROOM]: shown }
  })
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
        <div onKeyDown={onPageKeyDown}>
          {shown.map(message => (
            <MessageItem
              key={message.id}
              roomId={ROOM}
              message={message}
              isFirstOfGroup
              isLastOfGroup
            />
          ))}
        </div>
      )}
    </I18nProvider>,
    repository,
    undefined,
    { twakeTasksUrl: tasksUrl },
    {
      analytics,
      ...(reader && { taskReader: reader }),
      ...(editor && { taskEditor: editor })
    }
  )
  return { reader, repository, editor, analytics }
}

export const cards = (): HTMLElement[] => screen.queryAllByTestId('task-card')
export const card = (): Promise<HTMLElement> => screen.findByTestId('task-card')
export const settle = (): Promise<void> =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 50))
  })

export type EditableSeed = Omit<Seed, 'editor' | 'reader'> & {
  reader?: InMemoryTaskReader
}

export function renderEditable(seed: EditableSeed = {}): {
  reader: InMemoryTaskReader
  editor: InMemoryTaskEditor
  analytics: InMemoryAnalytics
  repository: InMemoryChatRepository
} {
  const reader =
    seed.reader ?? new InMemoryTaskReader(seed.tasks ?? { 'b1/CHAT-12': TASK })
  const editor = new InMemoryTaskEditor({ b1: OPTIONS }, reader)
  const { analytics, repository } = renderMessage({ ...seed, reader, editor })
  return { reader, editor, analytics, repository }
}

export const sectionButton = (shown: HTMLElement): HTMLElement =>
  within(shown).getByTestId('task-field-section')
export const assigneesButton = (shown: HTMLElement): HTMLElement =>
  within(shown).getByTestId('task-field-assignees')
export const sectionButtonByRole = (shown: HTMLElement): HTMLElement =>
  within(shown).getByRole('button', { name: /section/i })
export const assigneesButtonByRole = (shown: HTMLElement): HTMLElement =>
  within(shown).getByRole('button', { name: /assignees/i })

export async function openSections(shown: HTMLElement): Promise<void> {
  fireEvent.click(sectionButton(shown))
  await screen.findByRole('menuitemradio', { name: 'To do' })
}
export async function openAssignees(shown: HTMLElement): Promise<void> {
  fireEvent.click(assigneesButton(shown))
  await screen.findByRole('menuitemcheckbox', { name: 'Carol Petit' })
}
export const choose = (role: string, name: string): void => {
  fireEvent.click(screen.getByRole(role, { name }))
}
export const savedEvents = (analytics: InMemoryAnalytics): unknown[] =>
  analytics.events.filter(event => event.name.startsWith('task_card_'))
export const notices = (): Promise<HTMLElement[]> =>
  screen.findAllByTestId('task-card-notice')

export function hold(
  editor: InMemoryTaskEditor,
  method: 'moveTask' | 'setAssignees'
): { release: () => void; fail: () => void } {
  let settleCall: (ok: boolean) => void = () => undefined
  const gate = new Promise<boolean>(resolve => {
    settleCall = resolve
  })
  const wait = async (): Promise<void> => {
    if (!(await gate)) throw new Error('Refused')
  }
  if (method === 'moveTask') {
    const original = editor.moveTask.bind(editor)
    editor.moveTask = async args => {
      await wait()
      await original(args)
    }
  } else {
    const original = editor.setAssignees.bind(editor)
    editor.setAssignees = async args => {
      await wait()
      await original(args)
    }
  }
  return {
    release: () => {
      settleCall(true)
    },
    fail: () => {
      settleCall(false)
    }
  }
}

export function holdReads(reader: InMemoryTaskReader): () => void {
  const read = reader.readTask.bind(reader)
  let release: () => void = () => undefined
  const gate = new Promise<void>(resolve => {
    release = resolve
  })
  reader.readTask = async ref => {
    await gate
    return read(ref)
  }
  return release
}

export function tasksAlsoChanges(
  editor: InMemoryTaskEditor,
  reader: InMemoryTaskReader,
  change: (task: TaskSummary) => TaskSummary
): void {
  const move = editor.moveTask.bind(editor)
  const assign = editor.setAssignees.bind(editor)
  editor.moveTask = async args => {
    await move(args)
    reader.edit('b1', 't-12', change)
  }
  editor.setAssignees = async args => {
    await assign(args)
    reader.edit('b1', 't-12', change)
  }
}

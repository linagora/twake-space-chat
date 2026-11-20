// The room composer as the specs of « Schedule message » render it (#1185).
import { fireEvent, screen } from '@testing-library/react'

import { ConversationComposer } from '@/ui/ConversationComposer'

import { type InMemoryScheduledMessages } from './fakes/InMemoryScheduledMessages'
import { renderScheduling, ROOM, type SchedulingScreen } from './scheduling'

export interface ComposerCase {
  /** The room's own text composer; false in a thread. True by default. */
  canSchedule?: boolean
  isEncrypted?: boolean
  isEditing?: boolean
  hasFiles?: boolean
  server?: InMemoryScheduledMessages
}

export interface ComposerScreen extends SchedulingScreen {
  onSend: jest.Mock
  onOpenScheduled: jest.Mock
}

export function renderScheduleComposer(own: ComposerCase = {}): ComposerScreen {
  const onSend = jest.fn()
  const onOpenScheduled = jest.fn()
  const messageActions = {
    composer: {
      key: 'composer',
      context: null,
      initialText: own.isEditing ? 'draft' : '',
      isEditing: own.isEditing ?? false,
      initialPicked: [],
      onPickedChange: () => undefined,
      onSend,
      onTextChange: () => undefined,
      editLatest: () => false
    }
  } as never
  const uploads = {
    composerFocus: { current: null },
    gif: { tab: null },
    attach: () => undefined,
    drive: { button: undefined },
    attachments: {
      composerAttachments: own.hasFiles
        ? {
            items: [
              { id: 'a', name: 'photo.png', kind: 'image', src: 'blob:photo' }
            ],
            openLabel: (name: string) => `Open ${name}`,
            removeLabel: (name: string) => `Remove ${name}`,
            onOpen: () => undefined,
            onRemove: () => undefined
          }
        : undefined,
      confirm: jest.fn()
    }
  } as never
  const screenOf = renderScheduling(
    <ConversationComposer
      roomId={ROOM}
      canSendSilently
      canSchedule={own.canSchedule ?? true}
      isEncrypted={own.isEncrypted ?? false}
      placeholder="Message"
      messageActions={messageActions}
      uploads={uploads}
      botCommands={{ commands: [], suggest: () => [] }}
      messages={[]}
      report={() => undefined}
      onOpenScheduled={onOpenScheduled}
    />,
    own.server
  )
  return { ...screenOf, onSend, onOpenScheduled }
}

export const SILENT = 'chat.sendSilently'
export const ENTRY = 'chat.scheduleMessage'

export const field = (): HTMLElement =>
  screen.getByRole('textbox', { name: 'Message' })

// The browser writes the page, then says so with an input event
export function typeInto(value: string): void {
  const input = field()
  input.focus()
  input.textContent = value
  const node = input.firstChild ?? input
  document
    .getSelection()
    ?.setBaseAndExtent(node, value.length, node, value.length)
  fireEvent.input(input)
}

/** Types a draft and opens the menu of Send on it. */
export function openSendMenu(text = 'see you at nine'): void {
  typeInto(text)
  fireEvent.contextMenu(screen.getByRole('button', { name: 'common.send' }))
}

/** The entries of the open menu of Send, by their test id. */
export const menuEntries = (): (string | null)[] =>
  screen
    .getAllByRole('menuitem')
    .map(entry => entry.getAttribute('data-testid'))

/** Opens the picker on a draft, once the server said it can schedule. */
export async function openPicker(
  text = 'see you at nine'
): Promise<HTMLElement> {
  openSendMenu(text)
  fireEvent.click(await screen.findByTestId('composer-schedule'))
  return screen.findByRole('dialog')
}

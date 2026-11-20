// The room composer as the specs of « Schedule message » render it (#1185).
import { fireEvent, screen } from '@testing-library/react'
import { useState, type ReactElement } from 'react'

import { ConversationComposer } from '@/ui/ConversationComposer'

import { type InMemoryScheduledMessages } from './fakes/InMemoryScheduledMessages'
import { renderScheduling, ROOM, type SchedulingScreen } from './scheduling'

export interface ComposerCase {
  /** The room's own text composer; false in a thread. True by default. */
  canSchedule?: boolean
  isEncrypted?: boolean
  isEditing?: boolean
  hasFiles?: boolean
  /** The message being answered: its bar shows over the field. */
  replyTo?: { id: string; senderName: string; text: string }
  /**
   * Mounted as the footer of a room mounts it (`focusKey`, the room): the
   * field takes the caret where the pointer is a mouse. The spec gives
   * `window.matchMedia`, which jsdom lacks.
   */
  takesCaret?: boolean
  server?: InMemoryScheduledMessages
}

export interface ComposerScreen extends SchedulingScreen {
  onSend: jest.Mock
  onOpenScheduled: jest.Mock
}

// The composer of a room as `useMessageActions` gives it: the reply is its
// state, shown in the bar (`context`), dropped by `reply.clear`, by the
// Cancel of the bar and by a send
function RoomComposer({
  own,
  onSend,
  onOpenScheduled
}: {
  own: ComposerCase
  onSend: jest.Mock
  onOpenScheduled: jest.Mock
}): ReactElement {
  const [replyTo, setReplyTo] = useState(own.replyTo ?? null)
  const clear = (): void => {
    setReplyTo(null)
  }
  const messageActions = {
    composer: {
      key: 'composer',
      context: replyTo
        ? {
            title: `chat.replyingTo ${replyTo.senderName}`,
            text: replyTo.text,
            cancelLabel: 'common.cancel',
            onCancel: clear
          }
        : null,
      initialText: own.isEditing ? 'draft' : '',
      isEditing: own.isEditing ?? false,
      initialPicked: [],
      onPickedChange: () => undefined,
      onSend: (...sent: unknown[]) => {
        onSend(...sent)
        clear()
      },
      clearDraft: () => undefined,
      reply: { id: replyTo?.id ?? null, clear },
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
  return (
    <ConversationComposer
      roomId={ROOM}
      focusKey={own.takesCaret ? ROOM : undefined}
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
    />
  )
}

export function renderScheduleComposer(own: ComposerCase = {}): ComposerScreen {
  const onSend = jest.fn()
  const onOpenScheduled = jest.fn()
  const screenOf = renderScheduling(
    <RoomComposer
      own={own}
      onSend={onSend}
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

/**
 * What the message field holds, read by its test id: while the picker is
 * open the page behind it is hidden from the roles (a modal dialog).
 */
export const draft = (): string =>
  screen.getByTestId('composer-input').textContent

/** The bar of the message being answered, over the field; null without one. */
export const replyBar = (): HTMLElement | null =>
  screen.queryByText(/^chat\.replyingTo/)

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

import { fireEvent, screen } from '@testing-library/react'
import { useState, type ReactElement } from 'react'

import { ConversationComposer } from '@/ui/ConversationComposer'

import { type InMemoryScheduledMessages } from './fakes/InMemoryScheduledMessages'
import { renderScheduling, ROOM, type SchedulingScreen } from './scheduling'

export interface ComposerCase {
  canSchedule?: boolean
  isEncrypted?: boolean
  isEditing?: boolean
  hasFiles?: boolean
  replyTo?: { id: string; senderName: string; text: string }
  takesCaret?: boolean
  server?: InMemoryScheduledMessages
}

export interface ComposerScreen extends SchedulingScreen {
  onSend: jest.Mock
  onOpenScheduled: jest.Mock
}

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

export const draft = (): string =>
  screen.getByTestId('composer-input').textContent

export const replyBar = (): HTMLElement | null =>
  screen.queryByText(/^chat\.replyingTo/)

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

export function openSendMenu(text = 'see you at nine'): void {
  typeInto(text)
  fireEvent.contextMenu(screen.getByRole('button', { name: 'common.send' }))
}

export const menuEntries = (): (string | null)[] =>
  screen
    .getAllByRole('menuitem')
    .map(entry => entry.getAttribute('data-testid'))

export async function openPicker(
  text = 'see you at nine'
): Promise<HTMLElement> {
  openSendMenu(text)
  fireEvent.click(await screen.findByTestId('composer-schedule'))
  return screen.findByRole('dialog')
}

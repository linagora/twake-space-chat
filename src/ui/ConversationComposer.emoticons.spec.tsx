/** @jest-environment jsdom */
import { act, fireEvent, screen } from '@testing-library/react'

import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { renderInChatApp } from '@/test/renderInChatApp'

import { ConversationComposer } from './ConversationComposer'

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const ROOM = '!room:localhost'
const LIST = 'chat.emojiSuggestions'

type Send = jest.Mock<undefined, [string, unknown[]]>

const renderComposer = (onSend: Send): void => {
  const messageActions = {
    composer: {
      key: 'composer',
      context: null,
      initialText: '',
      isEditing: false,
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
    attachments: { composerAttachments: undefined, confirm: jest.fn() }
  } as never
  renderInChatApp(
    <ConversationComposer
      roomId={ROOM}
      placeholder="Message"
      messageActions={messageActions}
      uploads={uploads}
      botCommands={{ commands: [], suggest: () => [] }}
      messages={[]}
      report={() => undefined}
    />,
    new InMemoryChatRepository({}),
    new InMemoryRoomManagement('@a:localhost')
  )
}

const field = (): HTMLElement =>
  screen.getByRole('textbox', { name: 'Message' })
const typeInto = async (value: string): Promise<void> => {
  const input = field()
  act(() => {
    input.focus()
  })
  input.textContent = value
  const node = input.firstChild ?? input
  document
    .getSelection()
    ?.setBaseAndExtent(node, value.length, node, value.length)
  fireEvent.input(input)
  await act(async () => {
    await Promise.resolve()
  })
}

describe('ConversationComposer emoticons', () => {
  it.each([':P', ':D', ':p', ':o', ':O', ':v', ':V'])(
    'offers no emoji names after « ok %s »: it is an emoticon',
    async emoticon => {
      renderComposer(jest.fn())
      await typeInto(`ok ${emoticon}`)

      expect(screen.queryByRole('listbox', { name: LIST })).toBeNull()
    }
  )

  it('sends « ok 😛 » on Enter after « ok :P », not the first emoji name offered', async () => {
    const onSend: Send = jest.fn()
    renderComposer(onSend)
    await typeInto('ok :P')
    fireEvent.keyDown(field(), { key: 'Enter' })

    expect(onSend).toHaveBeenCalledTimes(1)
    expect(onSend.mock.calls[0]?.[0]).toBe('ok 😛')
  })

  it('sends « ok :v » as typed on Enter', async () => {
    const onSend: Send = jest.fn()
    renderComposer(onSend)
    await typeInto('ok :v')
    fireEvent.keyDown(field(), { key: 'Enter' })

    expect(onSend.mock.calls[0]?.[0]).toBe('ok :v')
  })

  it.each([':pa', ':Pa', ':d'])(
    'still offers the emoji names after « %s »',
    async typed => {
      renderComposer(jest.fn())
      await typeInto(typed)

      expect(screen.getByRole('listbox', { name: LIST })).toBeTruthy()
    }
  )
})

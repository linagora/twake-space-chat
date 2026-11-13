/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { computeRole } from '@/domain/roomManagement'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { renderInChatApp } from '@/test/renderInChatApp'

import { ConversationComposer } from './ConversationComposer'

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const ROOM = '!room:localhost'

// Pierre is « Pierre (team lead) » for the user alone: the text and the
// link once sent carry his Matrix name (D302)
const renderComposer = (): void => {
  const manage = new InMemoryRoomManagement('@a:localhost')
  manage.members.set(ROOM, [
    {
      userId: '@pierre:localhost',
      name: 'Pierre (team lead)',
      matrixName: 'Pierre Martin',
      avatarUrl: null,
      powerLevel: 0,
      role: computeRole(0),
      isInvited: false,
      isBot: false,
      isReadOnly: false,
      isCreator: false,
      isOwner: false
    }
  ])
  const messageActions = {
    composer: {
      key: 'composer',
      context: null,
      initialText: '',
      initialPicked: [],
      onPickedChange: () => undefined,
      onSend: () => undefined,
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
    manage
  )
}

const field = (): HTMLElement =>
  screen.getByRole('textbox', { name: 'Message' })
// The browser writes the page, then says so with an input event
const typeInto = (value: string): void => {
  const input = field()
  input.focus()
  input.textContent = value
  const node = input.firstChild ?? input
  document
    .getSelection()
    ?.setBaseAndExtent(node, value.length, node, value.length)
  fireEvent.input(input)
}
const pickPierre = async (typed: string): Promise<void> => {
  typeInto(typed)
  // The members come in once read; Enter takes the first offered
  const [first] = await screen.findAllByRole('option')
  expect(first?.textContent).toContain('Pierre (team lead)')
  fireEvent.keyDown(field(), { key: 'Enter' })
}
const marks = (): string[] =>
  [...field().querySelectorAll('[data-mention]')].map(mark => mark.textContent)

describe('ConversationComposer', () => {
  // Report of 2026-11-09: the name picked looked like plain text in the
  // field, while once sent it is a link
  it('marks the member picked after « @ » in the field, by the name the message will link', async () => {
    renderComposer()
    await pickPierre('Hi @pie')

    expect(field().textContent).toBe('Hi Pierre Martin ')
    expect(marks()).toEqual(['Pierre Martin'])
  })

  it('marks the name only where the send links it: whole, not glued to a word', async () => {
    renderComposer()
    await pickPierre('Hi @pie')
    typeInto('Hi Pierre Martinx and Pierre Martin')

    expect(marks()).toEqual(['Pierre Martin'])
  })
})

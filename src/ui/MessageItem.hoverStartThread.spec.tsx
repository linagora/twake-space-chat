/** @jest-environment jsdom */
import { fireEvent, render, screen, within } from '@testing-library/react'

import { Icon } from '@linagora/twake-icons'

import { type Message } from '@/domain/message'
import { Thread } from '@/ds/icons'
import { aMessage, aRoom, aThread } from '@/test/builders'
import { hoverOn } from '@/test/engageMessage'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { MessageItem } from './MessageItem'
import { type MessageActions } from './useMessageActions'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined,
  useLocation: () => ({ pathname: '/rooms/x', search: '' })
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const ROOM = '!r'
const START = 'chat.startThread'
beforeEach(() => {
  stubMediaBrowser()
})

const actions = (overrides: Partial<MessageActions> = {}): MessageActions => ({
  onReply: jest.fn(),
  onCopyLink: jest.fn(),
  onReact: jest.fn(),
  onRetry: jest.fn(),
  onDiscard: jest.fn(),
  isPinned: false,
  save: { isSaved: false, onToggle: jest.fn() },
  ...overrides
})

function renderMessage(
  options: {
    message?: Partial<Message>
    actions?: MessageActions
    onOpenThread?: ((threadId: string) => void) | null
  } = {}
): { onOpenThread: jest.Mock } {
  const onOpenThread = jest.fn()
  const message = aMessage({
    id: '$m',
    text: 'hello',
    sentAt: 1,
    ...options.message
  })
  renderInChatApp(
    <MessageItem
      roomId={ROOM}
      message={message}
      isFirstOfGroup
      isLastOfGroup
      actions={options.actions ?? actions()}
      onOpenThread={
        options.onOpenThread === null
          ? undefined
          : (options.onOpenThread ?? onOpenThread)
      }
    />,
    new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM })],
      messages: { [ROOM]: [message] }
    })
  )
  hoverOn(screen.getByRole('article'))
  return { onOpenThread }
}

const toolbar = (): HTMLElement => screen.getByTestId('message-toolbar')
const hoverStart = (): HTMLElement | null =>
  within(toolbar()).queryByRole('button', { name: START })

function menuOffersStart(): boolean {
  fireEvent.click(
    within(toolbar()).getByRole('button', { name: 'chat.actions' })
  )
  return screen.queryByRole('menuitem', { name: START }) !== null
}

const drawnIn = (element: HTMLElement): (string | null)[] =>
  [...element.querySelectorAll('svg path')].map(path => path.getAttribute('d'))

function threadLogo(): (string | null)[] {
  const drawn = drawnIn(render(<Icon icon={Thread} />).container)
  expect(drawn).toEqual([expect.stringMatching(/^M/)])
  return drawn
}

describe('MessageItem, « Start a thread » on the hover of a message', () => {
  it('a message with no thread yet offers « Start a thread » beside the bubble', () => {
    renderMessage()
    expect(hoverStart()).not.toBeNull()
  })

  it('shows it between Reply and « … »', () => {
    renderMessage()
    const names = within(toolbar())
      .getAllByRole('button')
      .map(button => button.getAttribute('aria-label') ?? '')
      .filter(name => ['chat.reply', START, 'chat.actions'].includes(name))
    expect(names).toEqual(['chat.reply', START, 'chat.actions'])
  })

  it('opens the thread of that message', () => {
    const { onOpenThread } = renderMessage()
    fireEvent.click(within(toolbar()).getByRole('button', { name: START }))
    expect(onOpenThread).toHaveBeenCalledTimes(1)
    expect(onOpenThread).toHaveBeenCalledWith('$m')
  })

  it('names itself by its tooltip, never by a native title', () => {
    renderMessage()
    const button = within(toolbar()).getByRole('button', { name: START })
    expect(button.hasAttribute('title')).toBe(false)
  })

  it('draws the thread logo on the hover button', () => {
    renderMessage()
    const button = within(toolbar()).getByRole('button', { name: START })
    expect(drawnIn(button)).toEqual(threadLogo())
  })

  it('draws the thread logo on the item of the « … » menu', () => {
    renderMessage()
    expect(menuOffersStart()).toBe(true)
    const item = screen.getByRole('menuitem', { name: START })
    expect(drawnIn(item)).toEqual(threadLogo())
  })

  it('is offered on hover exactly when the « … » menu offers it', () => {
    renderMessage()
    expect(hoverStart()).not.toBeNull()
    expect(menuOffersStart()).toBe(true)
  })

  it.each<[string, Parameters<typeof renderMessage>[0]]>([
    [
      'inside a thread window (no way to open a thread)',
      { onOpenThread: null }
    ],
    [
      'on a message that already has a thread',
      { message: { thread: aThread({ threadId: '$m' }) } }
    ],
    [
      'where the user cannot reply',
      { actions: actions({ onReply: undefined }) }
    ],
    [
      'on a message that could not be decrypted',
      { message: { undecryptable: 'missing_keys' } }
    ]
  ])('is not offered %s, on hover nor in the menu', (_where, options) => {
    renderMessage(options)
    expect(
      within(toolbar()).getByRole('button', { name: 'chat.actions' })
    ).toBeTruthy()
    expect(hoverStart()).toBeNull()
    expect(menuOffersStart()).toBe(false)
  })
})

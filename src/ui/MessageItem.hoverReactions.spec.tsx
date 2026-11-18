/** @jest-environment jsdom */
// Feedback 2026-11-18: the quick reactions of the hover stayed on screen when
// the pointer left the message, a second one drawn over another message.
// The bar shows on `:hover`, on `:focus-visible` inside it and on an open
// `aria-expanded` button (MessageBubble); a menu or picker opened with the
// pointer must not leave the keyboard parked on a button of the bar once it
// closes (a focus restored after a script focus counts as focus-visible), and
// no button may stay « expanded » (D489: the bar hides only while the « … »
// menu is open).
import {
  act,
  configure,
  fireEvent,
  screen,
  waitFor
} from '@testing-library/react'

import { I18n } from 'twake-i18n'

import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { MessageToolbarFor } from './MessageItem'
import { type MessageActions } from './useMessageActions'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: object) =>
      params ? `${key} ${JSON.stringify(params)}` : key,
    lang: 'en'
  })
}))

const ROOM = '!r'

// The picker of emojis renders heavy: a loaded machine needs more than the
// 5 s of a test and the 1 s of findBy / waitFor.
jest.setTimeout(30_000)
configure({ asyncUtilTimeout: 20_000 })

function renderToolbar(): void {
  stubMediaBrowser()
  const actions: MessageActions = {
    onReact: jest.fn(),
    onRetry: jest.fn(),
    onDiscard: jest.fn(),
    onCopyLink: jest.fn(),
    isPinned: false,
    save: { isSaved: false, onToggle: jest.fn() }
  }
  renderInChatApp(
    <I18n
      lang="en"
      defaultLang="en"
      dictRequire={() => ({})}
      polyglot={null}
      context={null}
    >
      <div data-testid="row">
        <div data-message-toolbar>
          <MessageToolbarFor roomId={ROOM} messageId="$m" actions={actions} />
        </div>
      </div>
    </I18n>,
    new InMemoryChatRepository({ rooms: [aRoom({ id: ROOM })] })
  )
}

/** A press of the mouse: the browser focuses the button, then clicks it. */
async function pointerPress(button: HTMLElement): Promise<void> {
  await act(async () => {
    button.focus()
    fireEvent.click(button, { detail: 1 })
    await Promise.resolve()
  })
}

const inBar = (): boolean =>
  Boolean(document.activeElement?.closest('[data-message-toolbar]'))
const anyExpanded = (): boolean =>
  document.querySelector('[data-message-toolbar] [aria-expanded="true"]') !==
  null

describe('the quick reactions of a message, on hover', () => {
  it('leaves no focus on the bar once a reaction picked from the picker, opened with the pointer, is sent', async () => {
    renderToolbar()
    await pointerPress(await screen.findByTestId('hover-more-reactions'))
    const pick = (
      await screen.findAllByRole('button', { name: /^chat\.react /i })
    ).find(button => !button.closest('[data-message-toolbar]'))
    if (!pick) throw new Error('no reaction in the picker')
    await pointerPress(pick)

    await waitFor(() => {
      expect(screen.queryByRole('textbox')).toBeNull()
    })
    expect(inBar()).toBe(false)
    expect(anyExpanded()).toBe(false)
  })

  it('gives the keyboard back to the button that opened the picker when the keyboard opened it', async () => {
    renderToolbar()
    const chevron = await screen.findByTestId('hover-more-reactions')
    act(() => {
      chevron.focus()
    })
    fireEvent.click(chevron, { detail: 0 })
    await screen.findByRole('textbox')

    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: 'Escape'
    })

    await waitFor(() => {
      expect(screen.queryByRole('textbox')).toBeNull()
    })
    expect(document.activeElement).toBe(chevron)
  })

  it('leaves no focus on the bar nor an expanded button once the « … » menu, opened with the pointer, is closed by a reaction', async () => {
    renderToolbar()
    await pointerPress(await screen.findByTestId('message-more'))
    await screen.findByRole('menu')
    const quick = screen
      .getAllByRole('toolbar')
      .find(bar => !bar.closest('[data-message-toolbar]'))
    await pointerPress(quick?.querySelector('button') as HTMLElement)

    await waitFor(() => {
      expect(screen.queryByRole('menu')).toBeNull()
    })
    expect(inBar()).toBe(false)
    expect(anyExpanded()).toBe(false)
  })
})

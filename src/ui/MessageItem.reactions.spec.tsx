/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { MessageToolbarFor } from './MessageItem'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
jest.mock('./lazyPanels', () => ({
  ...jest.requireActual<object>('./lazyPanels'),
  EmojiPickerPanel: ({ label }: { label: string }) => (
    <input aria-label={label} />
  )
}))

const ROOM = '!r'

beforeEach(() => {
  stubMediaBrowser()
  jest.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(552)
})
afterEach(() => {
  jest.restoreAllMocks()
  jest.useRealTimers()
})

it('gives the keyboard to the search of the picker as it opens', () => {
  renderInChatApp(
    <MessageToolbarFor
      roomId={ROOM}
      messageId="$m"
      actions={{
        onCopyLink: () => undefined,
        onReact: () => undefined,
        onRetry: () => undefined,
        onDiscard: () => undefined,
        isPinned: false,
        save: { isSaved: false, onToggle: () => undefined }
      }}
    />,
    new InMemoryChatRepository({ rooms: [aRoom({ id: ROOM })] })
  )
  jest.useFakeTimers()

  const [more] = screen.getAllByRole('button', { name: 'chat.moreReactions' })
  if (!more) throw new Error('no « More reactions »')
  fireEvent.click(more)

  expect(document.activeElement).toBe(
    screen.getByRole('textbox', { name: 'chat.moreReactions' })
  )
})

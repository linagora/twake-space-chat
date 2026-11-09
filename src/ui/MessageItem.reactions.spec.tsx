/** @jest-environment jsdom */
// « More reactions » of a message opens the emoji picker with the keyboard in
// its search as it opens, not once the picker has finished entering: a name
// typed at once lands in the search (Emil skills audit, Dxxx).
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
// The chunk of the picker is fetched on idle after the first paint: loaded
// by the time the user asks for it. Its search field stands for it
jest.mock('./lazyPanels', () => ({
  ...jest.requireActual<object>('./lazyPanels'),
  EmojiPickerPanel: ({ label }: { label: string }) => (
    <input aria-label={label} />
  )
}))

const ROOM = '!r'

beforeEach(() => {
  stubMediaBrowser()
  // jsdom lays nothing out: a picker as tall as the real one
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

  // On hover, the chevron of the quick reactions over the message
  const [more] = screen.getAllByRole('button', { name: 'chat.moreReactions' })
  if (!more) throw new Error('no « More reactions »')
  fireEvent.click(more)

  expect(document.activeElement).toBe(
    screen.getByRole('textbox', { name: 'chat.moreReactions' })
  )
})

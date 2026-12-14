/** @jest-environment jsdom */
// Sentry 407: the browser cannot play a sound (play() rejects with a
// NotSupportedError). Nothing told the user, and the button could stay on
// « pause ». The user is told by a toast, « chat.audioUnplayable »; a play
// interrupted by a pause says nothing.
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { type Attachment } from '@/domain/attachment'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { MessageItem } from './MessageItem'
import { ToastHost } from './toasts'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const ROOM = '!r'
const sound = (voice: boolean): Attachment => ({
  kind: 'audio',
  name: 'sound.ogg',
  mimeType: 'audio/ogg',
  size: 1000,
  isEncrypted: false,
  dimensions: null,
  duration: 5_000,
  ...(voice ? { voice: { waveform: [100, 500, 900] } } : {})
})

function renderSound(
  isVoice: boolean,
  failure: string
): ReturnType<typeof stubMediaBrowser>['play'] {
  const { play } = stubMediaBrowser()
  jest
    .spyOn(HTMLMediaElement.prototype, 'pause')
    .mockImplementation(() => undefined)
  play.mockImplementation(function (this: HTMLMediaElement) {
    this.dispatchEvent(new Event('play'))
    return Promise.reject(new DOMException('cannot play', failure))
  })
  const message = aMessage({
    id: '$a',
    text: '',
    isOwn: true,
    sendStatus: 'sent',
    attachment: sound(isVoice)
  })
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM })],
    messages: { [ROOM]: [message] }
  })
  repository.attachmentContents.set('$a', new Uint8Array([1, 2, 3]))
  renderInChatApp(
    <>
      <MessageItem
        roomId={ROOM}
        message={message}
        isFirstOfGroup
        isLastOfGroup
      />
      <ToastHost />
    </>,
    repository
  )
  return play
}

/** The play button, once the sound is loaded and it can be pressed. */
async function playButton(name: string): Promise<HTMLElement> {
  const button = await screen.findByRole('button', { name })
  await waitFor(() => {
    expect((button as HTMLButtonElement).disabled).toBe(false)
  })
  return button
}

describe.each([
  ['a voice message', true, 'voice.play'],
  ['an audio file', false, 'audio.play']
])('%s the browser cannot play', (_name, isVoice, playLabel) => {
  it('tells the user by a toast, and the button is « play » again', async () => {
    renderSound(isVoice, 'NotSupportedError')

    fireEvent.click(await playButton(playLabel))

    expect(await screen.findByText('chat.audioUnplayable')).toBeTruthy()
    expect(screen.getByRole('button', { name: playLabel })).toBeTruthy()
  })

  it('says nothing when the play was interrupted by a pause', async () => {
    const play = renderSound(isVoice, 'AbortError')

    fireEvent.click(await playButton(playLabel))
    await waitFor(() => {
      expect(play).toHaveBeenCalled()
    })
    await new Promise(resolve => setTimeout(resolve, 50))

    expect(screen.queryByText('chat.audioUnplayable')).toBeNull()
  })
})

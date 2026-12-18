/** @jest-environment jsdom */
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { type Attachment } from '@/domain/attachment'
import { type Message } from '@/domain/message'
import {
  PEER,
  aScribe,
  englishOf,
  anEventId,
  renderAutoTranslatePane,
  setUpPage,
  show,
  tearDownPage,
  userIsThere,
  type AutoTranslatePane,
  type FakeScribe
} from '@/test/autoTranslatePane'
import { aMessage, aRoom } from '@/test/builders'

import { saveDisplayPreferences } from './displayPreferences'

jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/', search: '', state: null, key: 'k' }),
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useMatch: () => null,
  useParams: () => ({}),
  useNavigationType: () => 'POP',
  NavigationType: { Replace: 'REPLACE', Pop: 'POP', Push: 'PUSH' }
}))
jest.mock('@/app/embedSignIn', () => ({ isEmbedded: () => false }))

const ROOM = '!flat:test'
const FIRST = 'Bonjour à tous, voici le premier message de la série'
const SENTENCE = 'Je pense que les photos sont dans le rapport de jeudi'
let SECOND = SENTENCE
const MARK = 'Translated by Scribe · Show original'

const text = (body: string, sentAt: number): Message =>
  aMessage({
    id: anEventId(),
    senderId: PEER,
    senderName: 'Peer',
    text: body,
    sentAt
  })

const photo = (name: string): Attachment => ({
  kind: 'image',
  name,
  mimeType: 'image/png',
  size: 1000,
  isEncrypted: false,
  dimensions: { width: 320, height: 180 },
  duration: null
})

const album = (): Message[] =>
  [1, 2].map(index =>
    aMessage({
      id: anEventId(),
      senderId: PEER,
      senderName: 'Peer',
      text: index === 2 ? SECOND : '',
      attachment: photo(`photo-${String(index)}.png`),
      sentAt: 10 + index
    })
  )

const open = async (
  messages: readonly Message[],
  autoTranslate: boolean,
  scribe?: FakeScribe
): Promise<AutoTranslatePane> => {
  saveDisplayPreferences({ bubbleAlign: 'left' })
  const pane = renderAutoTranslatePane({
    rooms: [{ room: aRoom({ id: ROOM }), messages }],
    autoTranslate: autoTranslate ? 'translate-english' : null,
    ...(scribe && { scribe })
  })
  await waitFor(() => {
    expect(screen.getAllByTestId('message').length).toBeGreaterThan(0)
  })
  userIsThere()
  await pane.settled()
  return pane
}

const messageOf = (id: string): HTMLElement => {
  const anchor = document.getElementById(`message-${id}`)
  if (!anchor) throw new Error(`no message ${id}`)
  return anchor
}

const emptyCaptions = (box: HTMLElement): Element[] =>
  [...box.querySelectorAll('.MuiTypography-caption')].filter(
    caption => caption.textContent === ''
  )

beforeEach(() => {
  SECOND = `${SENTENCE} ${anEventId()}`
  setUpPage()
})
afterEach(tearDownPage)

describe('« All on the left »: a message that follows another of the same author', () => {
  it('has no empty marks element when it is not translated', async () => {
    const [one, two] = [text(FIRST, 1), text(SECOND, 2)] as const
    const messages = [one, two]
    await open(messages, false)

    const second = messageOf(two.id)
    expect(within(second).getByText(SECOND)).toBeTruthy()
    expect(emptyCaptions(second)).toHaveLength(0)
  })

  it('still shows « Original » beside its translation', async () => {
    const [one, two] = [text(FIRST, 1), text(SECOND, 2)] as const
    const messages = [one, two]
    const pane = await open(messages, true)
    show(two.id)
    await pane.settled()

    const second = messageOf(two.id)
    expect(
      await within(second).findByRole('button', { name: MARK })
    ).toBeTruthy()
  })
})

describe('the mark of a translated message', () => {
  it('shows the original on « Original », then the translation again on « Translate »', async () => {
    const [one, two] = [text(FIRST, 1), text(SECOND, 2)] as const
    const pane = await open([one, two], true)
    show(one.id)
    show(two.id)
    await pane.settled()
    const second = messageOf(two.id)
    expect(await within(second).findByText(englishOf(SECOND))).toBeTruthy()

    fireEvent.click(within(second).getByTestId('message-show-original'))
    expect(await within(second).findByText(SECOND)).toBeTruthy()
    expect(within(second).queryByText(englishOf(SECOND))).toBeNull()
    expect(within(second).queryByTestId('message-show-original')).toBeNull()

    fireEvent.click(within(second).getByTestId('message-show-translation'))
    expect(await within(second).findByText(englishOf(SECOND))).toBeTruthy()
    expect(within(second).getByTestId('message-show-original')).toBeTruthy()
  })
})

describe('« All on the left »: an album that follows a message of the same author', () => {
  it('has no empty marks element when its caption is not translated', async () => {
    await open([text(FIRST, 1), ...album()], false)

    const last = screen
      .getByText(SECOND)
      .closest<HTMLElement>('[role="article"]')
    if (!last) throw new Error('no album')
    expect(emptyCaptions(last)).toHaveLength(0)
  })

  it('still shows « Original » beside the translated caption', async () => {
    const photos = album()
    const pane = await open([text(FIRST, 1), ...photos], true)
    for (const photo of photos) show(photo.id)
    await pane.settled()

    expect(await screen.findByRole('button', { name: MARK })).toBeTruthy()
  })
})

describe('« All on the left »: a message being translated', () => {
  it('has none while the Scribe is still translating it', async () => {
    const [one, two] = [text(FIRST, 1), text(SECOND, 2)] as const
    const messages = [one, two]
    const scribe = aScribe({ isHeld: true })
    await open(messages, true, scribe)
    show(two.id)
    await waitFor(() => {
      expect(scribe.held()).toBe(1)
    })

    const second = messageOf(two.id)
    expect(emptyCaptions(second)).toHaveLength(0)
    scribe.release()
  })
})

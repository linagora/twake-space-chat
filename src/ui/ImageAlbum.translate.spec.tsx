/** @jest-environment jsdom */
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { type Attachment } from '@/domain/attachment'
import { type Message } from '@/domain/message'
import { type Room } from '@/domain/room'
import {
  ME,
  PEER,
  aScribe,
  anEventId,
  englishOf,
  renderAutoTranslatePane,
  setUpPage,
  show,
  tearDownPage,
  userIsAway,
  userIsThere,
  type AutoTranslatePane,
  type FakeScribe
} from '@/test/autoTranslatePane'
import { aMessage, aRoom } from '@/test/builders'

/*
 * The caption of photos is translated as any text (reported by the product
 * owner, 2026-12-02; D588, D617, D826, D832): the text alone goes to the
 * Scribe. Photos sent together show as one album whose caption goes with the
 * last one (D89): whichever photo is clicked, that caption is translated.
 * Every flow runs on a photo alone too.
 */

// react-router ships as ES modules only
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

const ROOM = '!photos:test'
const CAPTION = 'Bonjour à tous, voici les photos de la réunion de l’équipe'
const EDITED = 'Je pense que les photos sont dans le rapport de jeudi'
const ENGLISH = 'I think that the photos are ready for the review on Thursday'
const TRANSLATE = 'Translate with Scribe'
const MARK = 'Translated by Scribe · Show original'
const AGAIN = 'Translate · Show translation by Scribe'
const WORKING = 'Scribe is translating…'
const LANGUAGES = [
  'French',
  'English',
  'Russian',
  'Vietnamese',
  'German',
  'Spanish',
  'Italian',
  'Mongolian'
]

const photo = (name: string): Attachment => ({
  kind: 'image',
  name,
  mimeType: 'image/png',
  size: 1000,
  isEncrypted: false,
  dimensions: { width: 320, height: 180 },
  duration: null
})

/** `count` photos of Peer sent together, the caption on the last one. */
const photos = (
  count: number,
  caption = CAPTION,
  overrides: Partial<Message> = {}
): Message[] =>
  Array.from({ length: count }, (_, index) =>
    aMessage({
      id: anEventId(),
      senderId: PEER,
      senderName: 'Peer',
      text: index === count - 1 ? caption : '',
      attachment: photo(`photo-${String(index + 1)}.png`),
      sentAt: index + 1,
      ...overrides
    })
  )

const photoButtons = (): HTMLElement[] =>
  screen.getAllByRole('button', { name: /photo-\d\.png/ })

interface OpenedPane extends AutoTranslatePane {
  /** The reads of the files of the messages, whole or by address. */
  mediaReads: () => number
}

const open = async (
  messages: readonly Message[],
  options: {
    room?: Partial<Room>
    autoTranslate?: boolean
    scribe?: FakeScribe | null
  } = {}
): Promise<OpenedPane> => {
  const pane = renderAutoTranslatePane({
    rooms: [{ room: aRoom({ id: ROOM, ...options.room }), messages }],
    autoTranslate: options.autoTranslate ? 'translate-english' : null,
    ...(options.scribe !== undefined && { scribe: options.scribe })
  })
  const contents = jest.spyOn(pane.repository, 'fetchAttachmentContent')
  const addresses = jest.spyOn(pane.repository, 'fetchAttachmentStreamUrl')
  await waitFor(() => {
    expect(photoButtons()).toHaveLength(messages.length)
  })
  // Several photos show as one album, one photo as a bubble of its own
  expect(screen.queryAllByTestId('image-album')).toHaveLength(
    messages.length > 1 ? 1 : 0
  )
  userIsThere()
  await pane.settled()
  return {
    ...pane,
    mediaReads: () => contents.mock.calls.length + addresses.mock.calls.length
  }
}

const at = (elements: readonly HTMLElement[], index: number): HTMLElement => {
  const element = elements.at(index)
  if (!element) throw new Error(`no element ${String(index)}`)
  return element
}

const rightClick = (element: HTMLElement): void => {
  fireEvent.contextMenu(element, { button: 2, clientX: 120, clientY: 200 })
}

const rightClickPhoto = (index: number) => (): void => {
  rightClick(at(photoButtons(), index))
}

const pressMoreOfTile = (index: number) => (): void => {
  const tile = at(screen.getAllByTestId('album-tile'), index)
  fireEvent.click(within(tile).getByRole('button', { name: 'Message actions' }))
}

const pressMoreOfAlbum = (): void => {
  const own = screen
    .getAllByRole('button', { name: 'Message actions' })
    .filter(button => !button.closest('[data-testid="album-tile"]'))
  expect(own).toHaveLength(1)
  fireEvent.click(at(own, 0))
}

const pickEnglish = async (): Promise<void> => {
  fireEvent.click(await screen.findByRole('menuitem', { name: 'AI' }))
  fireEvent.click(await screen.findByRole('menuitem', { name: TRANSLATE }))
  fireEvent.click(await screen.findByRole('menuitem', { name: 'English' }))
}

const expectNoTranslateInMenu = async (): Promise<void> => {
  // The menu is open: its other items are there
  expect(
    await screen.findByRole('menu', { name: 'Message actions' })
  ).toBeTruthy()
  expect(screen.getAllByRole('menuitem').length).toBeGreaterThan(0)
  expect(screen.queryByRole('menuitem', { name: /translate/i })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: 'AI' })).toBeNull()
}

const expectOriginalOnly = (caption = CAPTION): void => {
  expect(screen.getByText(caption)).toBeTruthy()
  expect(screen.queryByRole('button', { name: MARK })).toBeNull()
  expect(screen.queryByRole('button', { name: AGAIN })).toBeNull()
}

const ONLY_THE_CAPTION = [
  { roomId: ROOM, prompt: 'translate-english', text: CAPTION }
]

beforeEach(setUpPage)
afterEach(tearDownPage)

describe('an album with a caption offers « Translate with Scribe »', () => {
  it.each<[string, () => void]>([
    ['a right click on the first photo', rightClickPhoto(0)],
    ['a right click on the second photo', rightClickPhoto(1)],
    ['a right click on the last photo', rightClickPhoto(2)],
    [
      'a right click on the caption',
      () => {
        rightClick(screen.getByText(CAPTION))
      }
    ],
    ['the « … » of the first photo', pressMoreOfTile(0)],
    ['the « … » of the second photo', pressMoreOfTile(1)],
    ['the « … » of the last photo', pressMoreOfTile(2)],
    ['the « … » of the album', pressMoreOfAlbum]
  ])(
    'from %s, in the eight languages, and translates the caption',
    async (_case, openMenu) => {
      const pane = await open(photos(3))
      openMenu()
      fireEvent.click(await screen.findByRole('menuitem', { name: 'AI' }))
      fireEvent.click(await screen.findByRole('menuitem', { name: TRANSLATE }))
      for (const name of LANGUAGES)
        expect(await screen.findByRole('menuitem', { name })).toBeTruthy()
      fireEvent.click(screen.getByRole('menuitem', { name: 'English' }))

      expect(await screen.findByText(englishOf(CAPTION))).toBeTruthy()
      expect(screen.queryByText(CAPTION)).toBeNull()
      expect(pane.scribe?.asked).toEqual(ONLY_THE_CAPTION)
    }
  )
})

describe.each([
  ['a photo alone', 1],
  ['an album', 3]
])('the caption of %s, translated by hand', (_case, count) => {
  it('goes alone to the Scribe, once: no file name, no photo read or sent', async () => {
    const pane = await open(photos(count))
    const before = pane.mediaReads()
    // The photos were read to be drawn: the count sees the reads
    expect(before).toBeGreaterThan(0)

    rightClickPhoto(0)()
    await pickEnglish()
    await screen.findByText(englishOf(CAPTION))
    await pane.settled()

    expect(pane.scribe?.asked).toEqual(ONLY_THE_CAPTION)
    expect(pane.mediaReads()).toBe(before)
    expect(pane.repository.sentAttachments).toEqual([])
    // For the reader alone: nothing goes to the room
    expect(pane.repository.sentMessages).toEqual([])
  })

  it('says « Scribe is translating… » once under the caption, then shows the translation in its place, the photos kept', async () => {
    const scribe = aScribe({ isHeld: true })
    await open(photos(count), { scribe })
    rightClickPhoto(0)()
    await pickEnglish()

    expect(await screen.findAllByText(WORKING)).toHaveLength(1)
    expect(screen.getByText(CAPTION)).toBeTruthy()
    expect(photoButtons()).toHaveLength(count)

    scribe.release()
    expect(await screen.findByText(englishOf(CAPTION))).toBeTruthy()
    expect(screen.queryByText(CAPTION)).toBeNull()
    expect(screen.queryByText(WORKING)).toBeNull()
    expect(photoButtons()).toHaveLength(count)
  })

  it('« Original » beside the time brings the caption back, « Translate » the same translation, asked once (D826, D832)', async () => {
    const pane = await open(photos(count))
    rightClickPhoto(0)()
    await pickEnglish()
    const translation = await screen.findByText(englishOf(CAPTION))

    // One mark for the bubble: after the text, just before the time
    const mark = screen.getByRole('button', { name: MARK })
    expect(mark.textContent).toBe('Original')
    const time = at(screen.getAllByText(/^\d{1,2}:\d{2}/), -1)
    const follows = Node.DOCUMENT_POSITION_FOLLOWING
    expect(translation.compareDocumentPosition(mark) & follows).toBeTruthy()
    expect(mark.compareDocumentPosition(time) & follows).toBeTruthy()

    for (let round = 0; round < 2; round += 1) {
      fireEvent.click(screen.getByRole('button', { name: MARK }))
      expect(await screen.findByText(CAPTION)).toBeTruthy()
      expect(screen.queryByText(englishOf(CAPTION))).toBeNull()

      const again = screen.getByRole('button', { name: AGAIN })
      expect(again.textContent).toBe('Translate')
      fireEvent.click(again)
      expect(await screen.findByText(englishOf(CAPTION))).toBeTruthy()
      expect(screen.queryByText(CAPTION)).toBeNull()
    }
    expect(photoButtons()).toHaveLength(count)
    await pane.settled()
    expect(pane.scribe?.asked).toEqual(ONLY_THE_CAPTION)
  })

  it('stays as written when the Scribe fails, which is said', async () => {
    const pane = await open(photos(count), { scribe: aScribe({ fails: true }) })
    rightClickPhoto(0)()
    await pickEnglish()

    expect(await screen.findByText(/could not/i)).toBeTruthy()
    await pane.settled()
    expect(pane.scribe?.asked).toEqual(ONLY_THE_CAPTION)
    expectOriginalOnly()
    expect(screen.queryByText(WORKING)).toBeNull()
    expect(photoButtons()).toHaveLength(count)
  })

  it('edited since, shows its new words, the old translation dropped (D588)', async () => {
    const messages = photos(count)
    const pane = await open(messages)
    rightClickPhoto(0)()
    await pickEnglish()
    await screen.findByText(englishOf(CAPTION))

    await pane.receive(
      ROOM,
      messages.map(message =>
        message.text ? { ...message, text: EDITED, isEdited: true } : message
      )
    )

    expect(await screen.findByText(EDITED)).toBeTruthy()
    expect(screen.queryByText(englishOf(CAPTION))).toBeNull()
    expectOriginalOnly(EDITED)
  })
})

describe('an album offers no « Translate »', () => {
  it.each<[string, Message[], Parameters<typeof open>[1]]>([
    ['without a caption', photos(3, ''), {}],
    [
      'when it is the album of the user',
      photos(3, CAPTION, { senderId: ME, senderName: 'Me', isOwn: true }),
      {}
    ],
    [
      'in an encrypted channel whose owner left the Scribe off (D215)',
      photos(3),
      { room: { isEncrypted: true } }
    ],
    [
      'in an encrypted direct conversation (D215)',
      photos(3),
      { room: { kind: 'direct', isEncrypted: true, directUserId: PEER } }
    ],
    ['where the workplace has no Scribe', photos(3), { scribe: null }]
  ])('%s', async (_case, messages, options) => {
    await open(messages, options)
    rightClickPhoto(0)()
    await expectNoTranslateInMenu()
    fireEvent.keyDown(screen.getByRole('menu', { name: 'Message actions' }), {
      key: 'Escape'
    })
    await waitFor(() => {
      expect(screen.queryByRole('menu', { name: 'Message actions' })).toBeNull()
    })
    rightClickPhoto(2)()
    await expectNoTranslateInMenu()
  })
})

const showAll = (messages: readonly Message[]): void => {
  for (const message of messages) show(message.id)
}

describe.each([
  ['a photo alone', 1],
  ['an album', 3]
])('the caption of %s, translated automatically (D617)', (_case, count) => {
  it('is translated once on screen, asked once, the caption alone', async () => {
    const messages = photos(count)
    const pane = await open(messages, { autoTranslate: true })
    // Off screen: nothing is asked
    expect(pane.scribe?.asked).toEqual([])

    showAll(messages)

    expect(await screen.findByText(englishOf(CAPTION))).toBeTruthy()
    await pane.settled()
    expect(screen.queryByText(CAPTION)).toBeNull()
    expect(screen.getAllByRole('button', { name: MARK })).toHaveLength(1)
    expect(photoButtons()).toHaveLength(count)
    expect(pane.scribe?.asked).toEqual(ONLY_THE_CAPTION)
  })

  it('waits for the user to be there', async () => {
    const messages = photos(count)
    const pane = await open(messages, { autoTranslate: true })
    userIsAway()
    showAll(messages)
    await pane.settled()
    expect(pane.scribe?.asked).toEqual([])

    userIsThere()
    expect(await screen.findByText(englishOf(CAPTION))).toBeTruthy()
    expect(pane.scribe?.asked).toEqual(ONLY_THE_CAPTION)
  })

  it('keeps its language after « Original », even drawn again', async () => {
    const messages = photos(count)
    const pane = await open(messages, { autoTranslate: true })
    showAll(messages)
    fireEvent.click(await screen.findByRole('button', { name: MARK }))
    await screen.findByText(CAPTION)

    const next = aMessage({
      id: anEventId(),
      senderId: PEER,
      text: 'Hello',
      sentAt: 9
    })
    await pane.receive(ROOM, [...messages, next])
    await screen.findByText('Hello')
    showAll(messages)
    await pane.settled()

    expect(screen.getByText(CAPTION)).toBeTruthy()
    expect(screen.getByRole('button', { name: AGAIN })).toBeTruthy()
    expect(pane.scribe?.asked).toEqual(ONLY_THE_CAPTION)
  })

  it('a failure is silent and keeps the caption', async () => {
    const messages = photos(count)
    const pane = await open(messages, {
      autoTranslate: true,
      scribe: aScribe({ fails: true })
    })
    showAll(messages)
    await waitFor(() => {
      expect(pane.scribe?.asked).toEqual(ONLY_THE_CAPTION)
    })
    await pane.settled()
    expectOriginalOnly()
    expect(screen.queryByText(/could not/i)).toBeNull()
  })

  it.each<[string, string, Partial<Message>, Parameters<typeof open>[1]]>([
    ['the setting is off', CAPTION, {}, { autoTranslate: false }],
    ['it is in the language chosen already', ENGLISH, {}, {}],
    ['the user sent it', CAPTION, { senderId: ME, isOwn: true }, {}],
    [
      'the channel is encrypted, the Scribe on or not',
      CAPTION,
      {},
      { room: { isEncrypted: true, scribeOn: true } }
    ],
    [
      'the user is not signed in to the Scribe',
      CAPTION,
      {},
      { scribe: aScribe({ isSignedIn: false }) }
    ]
  ])(
    'is not translated when %s',
    async (_reason, caption, overrides, options) => {
      const messages = photos(count, caption, overrides)
      const pane = await open(messages, { autoTranslate: true, ...options })
      showAll(messages)
      await pane.settled()

      expect(pane.scribe?.asked).toEqual([])
      expect(pane.scribe?.signIns).toBe(0)
      expectOriginalOnly(caption)
    }
  )
})

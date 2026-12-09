/** @jest-environment jsdom */
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { type Message } from '@/domain/message'
import { type Room } from '@/domain/room'
import {
  PEER,
  aScribe,
  anEventId,
  englishOf,
  hide,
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
import { hoverOn } from '@/test/engageMessage'

/*
 * The automatic translation of received messages by the Scribe (2026-11-09):
 * off by default; when on, a message of someone else in another language is
 * translated once it is on screen and the user is there, shown as « Translate »
 * shows it (D588). Braked: the Scribe of the workplace pays for each request.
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

const ROOM = '!room:test'
const OTHER_ROOM = '!other:test'
const FRENCH = 'Bonjour à tous, on se voit demain pour la réunion de l’équipe ?'
const FRENCH_TOO = 'Je pense que le rapport est prêt pour la revue de jeudi'
const ENGLISH = 'I think that the report is ready for the review on Thursday'

const channel = (overrides: Partial<Room> = {}): Room =>
  aRoom({ id: ROOM, name: 'General', ...overrides })

/** A message of Peer, someone else, with an id no other spec used. */
const fromPeer = (text: string, overrides: Partial<Message> = {}): Message =>
  aMessage({
    id: anEventId(),
    senderId: PEER,
    senderName: 'Peer',
    text,
    ...overrides
  })

const open = async (
  messages: readonly Message[],
  options: {
    room?: Room
    autoTranslate?: 'translate-english' | null
    scribe?: FakeScribe | null
    otherRoom?: readonly Message[]
  } = {}
): Promise<AutoTranslatePane> => {
  const pane = renderAutoTranslatePane({
    rooms: [
      { room: options.room ?? channel(), messages },
      ...(options.otherRoom
        ? [
            {
              room: aRoom({ id: OTHER_ROOM, name: 'Other' }),
              messages: options.otherRoom
            }
          ]
        : [])
    ],
    autoTranslate:
      options.autoTranslate === undefined
        ? 'translate-english'
        : options.autoTranslate,
    ...(options.scribe !== undefined && { scribe: options.scribe })
  })
  const first = messages[0]
  if (first) await screen.findByText(first.text)
  userIsThere()
  return pane
}

const asked = (pane: AutoTranslatePane): string[] =>
  pane.scribe?.asked.map(({ text }) => text) ?? []

/** The sign of a translated bubble: its button back to the original. */
const shownAsTranslated = (): HTMLElement[] =>
  screen.queryAllByRole('button', {
    name: 'Translated by Scribe · Show original'
  })

/** The way back to a translation, after « Original » (2026-11-27). */
const AGAIN = 'Translate · Show translation by Scribe'

const translateAgainButtons = (): HTMLElement[] =>
  screen.queryAllByTestId('message-show-translation')

const pressOriginal = (): void => {
  fireEvent.click(
    screen.getByRole('button', { name: 'Translated by Scribe · Show original' })
  )
}

beforeEach(setUpPage)
afterEach(tearDownPage)

describe('a message of someone else in another language', () => {
  it('is translated into the language chosen once on screen, shown as « Translate » shows it', async () => {
    const message = fromPeer(FRENCH)
    const pane = await open([message])

    show(message.id)

    expect(await screen.findByText(englishOf(FRENCH))).toBeTruthy()
    expect(pane.scribe?.asked).toEqual([
      { roomId: ROOM, prompt: 'translate-english', text: FRENCH }
    ])
    // In place of the text, as « Translate » shows it (D588)
    expect(screen.queryByText(FRENCH)).toBeNull()
    // Upright, its one mark « Original » in the row of the time, and no
    // line under the text (Clément, 2026-11-26)
    expect(screen.getByText(englishOf(FRENCH)).closest('em, i')).toBeNull()
    expect(shownAsTranslated()).toHaveLength(1)
    expect(shownAsTranslated()[0]?.textContent).toBe('Original')
    expect(screen.queryByText('Translated by Scribe')).toBeNull()
    expect(pane.analytics.events).toContainEqual({
      name: 'message_auto_translated',
      roomId: ROOM,
      prompt: 'translate-english'
    })
    // For the reader alone: nothing goes to the room
    expect(pane.repository.sentMessages).toEqual([])
  })

  it('is not translated while off screen, and is once it comes on screen', async () => {
    const message = fromPeer(FRENCH)
    const pane = await open([message])

    await pane.settled()
    expect(asked(pane)).toEqual([])
    expect(shownAsTranslated()).toEqual([])

    show(message.id)
    expect(await screen.findByText(englishOf(FRENCH))).toBeTruthy()
    expect(asked(pane)).toEqual([FRENCH])
  })

  it('is not translated while the user is away, and is once they come back', async () => {
    const message = fromPeer(FRENCH)
    const pane = await open([message])
    userIsAway()

    show(message.id)
    await pane.settled()
    expect(asked(pane)).toEqual([])

    userIsThere()
    expect(await screen.findByText(englishOf(FRENCH))).toBeTruthy()
    expect(asked(pane)).toEqual([FRENCH])
  })

  it('« Show original » keeps the original of that message, even once seen again', async () => {
    const message = fromPeer(FRENCH)
    const pane = await open([message])
    show(message.id)
    await screen.findByText(englishOf(FRENCH))

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Translated by Scribe · Show original'
      })
    )

    expect(await screen.findByText(FRENCH)).toBeTruthy()
    expect(shownAsTranslated()).toEqual([])
    // Scrolled away and back: still the original, the Scribe not asked again
    hide(message.id)
    show(message.id)
    await pane.settled()
    expect(screen.getByText(FRENCH)).toBeTruthy()
    expect(screen.queryByText(englishOf(FRENCH))).toBeNull()
    expect(asked(pane)).toEqual([FRENCH])
  })

  it('after « Original », « Translate » shows the same translation again, as often as wanted, not asked again', async () => {
    const message = fromPeer(FRENCH)
    const pane = await open([message])
    show(message.id)
    await screen.findByText(englishOf(FRENCH))

    for (let round = 0; round < 2; round += 1) {
      pressOriginal()
      fireEvent.click(await screen.findByRole('button', { name: AGAIN }))

      expect(await screen.findByText(englishOf(FRENCH))).toBeTruthy()
      expect(screen.queryByText(FRENCH)).toBeNull()
      expect(shownAsTranslated()).toHaveLength(1)
      expect(translateAgainButtons()).toEqual([])
    }
    await pane.settled()
    expect(asked(pane)).toEqual([FRENCH])
  })

  it('« Original » on a translation asked by hand, before any automatic one, keeps the message in its language, even after another room', async () => {
    const message = fromPeer(FRENCH)
    const pane = await open([message], {
      otherRoom: [fromPeer('Nothing to see here')]
    })
    // Asked from the menu while the message is not on screen yet
    // The toolbar is mounted for the message the pointer is on
    hoverOn(screen.getByTestId('message'))
    fireEvent.click(screen.getByRole('button', { name: 'Message actions' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'AI' }))
    fireEvent.click(
      await screen.findByRole('menuitem', { name: 'Translate with Scribe' })
    )
    fireEvent.click(await screen.findByRole('menuitem', { name: 'English' }))
    await screen.findByText(englishOf(FRENCH))
    pressOriginal()
    await screen.findByText(FRENCH)

    show(message.id)
    await pane.settled()
    expect(asked(pane)).toEqual([FRENCH])

    pane.open(OTHER_ROOM)
    await screen.findByText('Nothing to see here')
    pane.open(ROOM)
    await screen.findByText(FRENCH)
    show(message.id)
    await pane.settled()
    expect(screen.getByText(FRENCH)).toBeTruthy()
    expect(screen.queryByText(englishOf(FRENCH))).toBeNull()
    expect(asked(pane)).toEqual([FRENCH])
  })

  it('after « Original » and another room, the original stays, « Translate » is offered and brings the translation back', async () => {
    const message = fromPeer(FRENCH)
    const pane = await open([message], {
      otherRoom: [fromPeer('Nothing to see here')]
    })
    show(message.id)
    await screen.findByText(englishOf(FRENCH))
    pressOriginal()
    await screen.findByText(FRENCH)

    pane.open(OTHER_ROOM)
    await screen.findByText('Nothing to see here')
    expect(translateAgainButtons()).toEqual([])
    pane.open(ROOM)
    await screen.findByText(FRENCH)
    show(message.id)
    await pane.settled()

    // Never re-applied by itself
    expect(screen.getByText(FRENCH)).toBeTruthy()
    expect(screen.queryByText(englishOf(FRENCH))).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: AGAIN }))
    expect(await screen.findByText(englishOf(FRENCH))).toBeTruthy()
    expect(shownAsTranslated()).toHaveLength(1)
    await pane.settled()
    expect(asked(pane)).toEqual([FRENCH])
  })
})

describe('what is never sent to the Scribe by itself', () => {
  it('nothing at all while the automatic translation is off, the default', async () => {
    const message = fromPeer(FRENCH)
    const pane = await open([message], { autoTranslate: null })

    show(message.id)
    await pane.settled()

    expect(asked(pane)).toEqual([])
    expect(screen.getByText(FRENCH)).toBeTruthy()
    expect(shownAsTranslated()).toEqual([])
  })

  it.each<[string, Partial<Message>]>([
    ['a message of the user', { isOwn: true, senderId: '@me:test' }],
    ['a message already in the language chosen', { text: ENGLISH }],
    ['a message too short to tell its language', { text: 'Merci beaucoup' }],
    [
      'a message that cannot be decrypted',
      { undecryptable: 'missing_keys', text: FRENCH_TOO }
    ]
  ])('%s, while its neighbour is translated', async (_case, skipped) => {
    const kept = fromPeer(FRENCH_TOO, skipped)
    const translated = fromPeer(FRENCH)
    const pane = await open([translated, kept])

    show(kept.id)
    show(translated.id)

    expect(await screen.findByText(englishOf(FRENCH))).toBeTruthy()
    await pane.settled()
    expect(asked(pane)).toEqual([FRENCH])
    expect(shownAsTranslated()).toHaveLength(1)
  })

  it.each<[string, Partial<Room>]>([
    [
      'an encrypted channel, even one whose owner turned the Scribe on',
      { isEncrypted: true, scribeOn: true }
    ],
    ['an encrypted channel without the Scribe (D215)', { isEncrypted: true }],
    [
      'an encrypted direct conversation',
      { kind: 'direct', isEncrypted: true, directUserId: PEER }
    ]
  ])('a message in %s', async (_case, room) => {
    const message = fromPeer(FRENCH)
    const pane = await open([message], { room: channel(room) })

    show(message.id)
    await pane.settled()

    expect(asked(pane)).toEqual([])
    expect(screen.getByText(FRENCH)).toBeTruthy()
    expect(shownAsTranslated()).toEqual([])
  })

  it('leaves « Translate with Scribe » in the menu of an encrypted channel whose owner turned the Scribe on', async () => {
    const message = fromPeer(FRENCH)
    await open([message], {
      room: channel({ isEncrypted: true, scribeOn: true })
    })

    // The toolbar is mounted for the message the pointer is on
    hoverOn(screen.getByTestId('message'))
    fireEvent.click(screen.getByRole('button', { name: 'Message actions' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'AI' }))

    expect(
      await screen.findByRole('menuitem', { name: 'Translate with Scribe' })
    ).toBeTruthy()
  })

  it('a message where the workplace has no Scribe', async () => {
    const message = fromPeer(FRENCH)
    const pane = await open([message], { scribe: null })

    show(message.id)
    await pane.settled()

    expect(screen.getByText(FRENCH)).toBeTruthy()
    expect(shownAsTranslated()).toEqual([])
  })

  it('a message while the user is not signed in to the Scribe: no sign-in popup either', async () => {
    const scribe = aScribe({ isSignedIn: false })
    const message = fromPeer(FRENCH)
    const pane = await open([message], { scribe })

    show(message.id)
    await pane.settled()

    expect(scribe.asked).toEqual([])
    expect(scribe.signIns).toBe(0)
    expect(screen.getByText(FRENCH)).toBeTruthy()
    expect(shownAsTranslated()).toEqual([])
  })
})

describe('one request per message', () => {
  it('a message drawn again (a new message below it) is not asked again', async () => {
    const message = fromPeer(FRENCH)
    const pane = await open([message])
    show(message.id)
    await screen.findByText(englishOf(FRENCH))

    const next = fromPeer('Hello')
    await pane.receive(ROOM, [message, next])
    await screen.findByText('Hello')
    show(message.id)
    await pane.settled()

    expect(screen.getByText(englishOf(FRENCH))).toBeTruthy()
    expect(asked(pane)).toEqual([FRENCH])
  })

  it('a message seen again after another room keeps its translation, not asked again', async () => {
    const message = fromPeer(FRENCH)
    const pane = await open([message], {
      otherRoom: [fromPeer('Nothing to see here')]
    })
    show(message.id)
    await screen.findByText(englishOf(FRENCH))

    pane.open(OTHER_ROOM)
    await screen.findByText('Nothing to see here')
    pane.open(ROOM)
    show(message.id)

    expect(await screen.findByText(englishOf(FRENCH))).toBeTruthy()
    await pane.settled()
    expect(asked(pane)).toEqual([FRENCH])
  })

  it('an edited message shows its new original, not translated again by itself', async () => {
    const message = fromPeer(FRENCH)
    const pane = await open([message])
    show(message.id)
    await screen.findByText(englishOf(FRENCH))

    await pane.receive(ROOM, [{ ...message, text: FRENCH_TOO, isEdited: true }])

    expect(await screen.findByText(FRENCH_TOO)).toBeTruthy()
    show(message.id)
    await pane.settled()
    expect(screen.queryByText(englishOf(FRENCH))).toBeNull()
    expect(screen.queryByText(englishOf(FRENCH_TOO))).toBeNull()
    expect(asked(pane)).toEqual([FRENCH])
  })

  it('a message edited after « Original » drops the old translation: its new text, no « Translate », even after another room', async () => {
    const message = fromPeer(FRENCH)
    const pane = await open([message], {
      otherRoom: [fromPeer('Nothing to see here')]
    })
    show(message.id)
    await screen.findByText(englishOf(FRENCH))
    pressOriginal()
    await screen.findByRole('button', { name: AGAIN })

    await pane.receive(ROOM, [{ ...message, text: FRENCH_TOO, isEdited: true }])

    expect(await screen.findByText(FRENCH_TOO)).toBeTruthy()
    expect(translateAgainButtons()).toEqual([])
    pane.open(OTHER_ROOM)
    await screen.findByText('Nothing to see here')
    pane.open(ROOM)
    await screen.findByText(FRENCH_TOO)
    show(message.id)
    await pane.settled()
    expect(translateAgainButtons()).toEqual([])
    expect(screen.queryByText(englishOf(FRENCH))).toBeNull()
    expect(asked(pane)).toEqual([FRENCH])
  })
})

describe('the brakes on the Scribe', () => {
  it('asks one message at a time, in the order they came on screen', async () => {
    const scribe = aScribe({ isHeld: true })
    const first = fromPeer(FRENCH)
    const second = fromPeer(FRENCH_TOO)
    const pane = await open([first, second], { scribe })

    show(first.id)
    show(second.id)
    await waitFor(() => {
      expect(asked(pane)).toEqual([FRENCH])
    })
    await pane.settled()
    // The first is still being answered: the second waits
    expect(asked(pane)).toEqual([FRENCH])
    expect(translateAgainButtons()).toEqual([])

    scribe.release()

    await waitFor(() => {
      expect(asked(pane)).toEqual([FRENCH, FRENCH_TOO])
    })
    scribe.release()
    expect(await screen.findByText(englishOf(FRENCH_TOO))).toBeTruthy()
    expect(screen.getByText(englishOf(FRENCH))).toBeTruthy()
  })

  it('a failure keeps the original, says nothing, and the next message is still translated', async () => {
    const failing = aScribe({ fails: true })
    const message = fromPeer(FRENCH)
    const pane = await open([message], { scribe: failing })

    show(message.id)
    await waitFor(() => {
      expect(asked(pane)).toEqual([FRENCH])
    })
    await pane.settled()

    expect(screen.getByText(FRENCH)).toBeTruthy()
    expect(shownAsTranslated()).toEqual([])
    expect(translateAgainButtons()).toEqual([])
    // No toast, no line of error: the user asked nothing
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByText(/could not translate/i)).toBeNull()
  })

  it('after a failure, the queue goes on with the next message', async () => {
    let fails = true
    const scribe = aScribe()
    const answer = scribe.rewrite
    scribe.rewrite = (roomId, prompt, text) => {
      if (!fails) return answer(roomId, prompt, text)
      fails = false
      scribe.asked.push({ roomId, prompt, text })
      return Promise.reject(new Error('503'))
    }
    const first = fromPeer(FRENCH)
    const second = fromPeer(FRENCH_TOO)
    const pane = await open([first, second], { scribe })

    show(first.id)
    show(second.id)

    expect(await screen.findByText(englishOf(FRENCH_TOO))).toBeTruthy()
    expect(screen.getByText(FRENCH)).toBeTruthy()
    expect(asked(pane)).toEqual([FRENCH, FRENCH_TOO])
  })
})

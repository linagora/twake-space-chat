/** @jest-environment jsdom */
import { screen, waitFor } from '@testing-library/react'

import { type Message } from '@/domain/message'
import {
  PEER,
  anEventId,
  englishOf,
  later,
  renderAutoTranslatePane,
  setUpPage,
  show,
  tearDownPage,
  userIsThere
} from '@/test/autoTranslatePane'
import { aMessage, aRoom } from '@/test/builders'

/*
 * The rate of the automatic translation (2026-11-09): at most 20 messages a
 * minute in a tab; beyond, a message is dropped, not kept for later, so that
 * a busy room never piles requests on the Scribe of the workplace. A file of
 * its own: the count of the minute lives as long as the page.
 */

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

const ROOM = '!busy:test'

/** The n-th French message of Peer: one the Scribe would translate. */
const french = (n: number): Message =>
  aMessage({
    id: anEventId(),
    senderId: PEER,
    senderName: 'Peer',
    sentAt: n,
    text: `Message ${String(n)} : je pense que la réunion est pour demain`
  })

beforeEach(setUpPage)
afterEach(tearDownPage)

it('translates 20 messages in a minute, drops the 21st, and goes on the next minute', async () => {
  const messages = Array.from({ length: 21 }, (_, n) => french(n + 1))
  const pane = renderAutoTranslatePane({
    rooms: [{ room: aRoom({ id: ROOM }), messages }],
    autoTranslate: 'translate-english'
  })
  const last = messages[20]
  if (!last) throw new Error('21 messages')
  await screen.findByText(last.text)
  userIsThere()

  for (const message of messages) show(message.id)

  await waitFor(() => {
    expect(pane.scribe?.asked).toHaveLength(20)
  })
  await pane.settled()
  expect(pane.scribe?.asked).toHaveLength(20)
  // The 21st stays as written, and is not kept for later
  expect(screen.getByText(last.text)).toBeTruthy()
  // Never translated: no way back to a translation either
  expect(screen.queryByTestId('message-show-translation')).toBeNull()
  expect(pane.scribe?.asked.map(({ text }) => text)).not.toContain(last.text)

  // A minute later, a new message is translated: the brake is per minute
  later(61_000)
  const next = french(22)
  await pane.receive(ROOM, [...messages, next])
  await screen.findByText(next.text)
  userIsThere()
  show(next.id)

  expect(await screen.findByText(englishOf(next.text))).toBeTruthy()
  expect(pane.scribe?.asked).toHaveLength(21)
  expect(pane.scribe?.asked.at(-1)?.text).toBe(next.text)
  expect(screen.getByText(last.text)).toBeTruthy()
}, 20_000)

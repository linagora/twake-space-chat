/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'
import { createElement } from 'react'

import { type Message } from '@/domain/message'
import type * as RichTextModule from '@/ds/RichText/RichText'
import {
  PEER,
  anEventId,
  renderAutoTranslatePane,
  setUpPage,
  tearDownPage
} from '@/test/autoTranslatePane'
import { aMessage, aRoom } from '@/test/builders'

/*
 * Issue #1446: one message any member can send made the whole app show the
 * crash screen for every reader of the room, again after a reload. A link
 * whose escapes cannot be decoded is a plain web link; a message that fails
 * to render shows a placeholder in its own row, and the rest of the
 * conversation stays usable.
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

// A bubble that fails to render, whatever the cause: its text drawn by
// RichText throws, as a broken escape did (#1446)
const BREAKS = 'this bubble breaks its render'
jest.mock('@/ds/RichText/RichText', () => {
  const actual = jest.requireActual<typeof RichTextModule>(
    '@/ds/RichText/RichText'
  )
  return {
    ...actual,
    RichText: (props: Parameters<typeof actual.RichText>[0]) => {
      if (props.text === BREAKS) throw new Error('render failed')
      return createElement(actual.RichText, props)
    }
  }
})

const ROOM = '!links:test'
/** What a bubble that cannot be drawn shows in its place. */
const PLACEHOLDER = 'This message cannot be shown.'

const fromPeer = (sentAt: number, overrides: Partial<Message>): Message =>
  aMessage({
    id: anEventId(),
    senderId: PEER,
    senderName: 'Peer',
    sentAt,
    ...overrides
  })

/** The pane on a room where `middle` comes between two plain messages. */
async function renderBetween(middle: Partial<Message>): Promise<void> {
  const before = fromPeer(1_000, { text: 'the message before' })
  const after = fromPeer(3_000, { text: 'the message after' })
  renderAutoTranslatePane({
    rooms: [
      {
        room: aRoom({ id: ROOM }),
        messages: [before, fromPeer(2_000, middle), after]
      }
    ],
    autoTranslate: null,
    scribe: null
  })
  expect(await screen.findByText('the message after')).toBeTruthy()
  expect(screen.getByText('the message before')).toBeTruthy()
}

/** Whether `first` comes before `second` in the page. */
const comesBefore = (first: Element, second: Element): boolean =>
  Boolean(
    first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING
  )

beforeEach(setUpPage)
afterEach(tearDownPage)

describe('a link with a broken escape (#1446)', () => {
  it.each([
    ['a person', 'https://matrix.to/#/%40%E0'],
    ['a room', 'https://matrix.to/#/%21%E0'],
    ['a room of Twake Chat', `${window.location.origin}/rooms/%E0`]
  ])('to %s is shown as a plain link', async (_, href) => {
    await renderBetween({
      text: 'x',
      html: `<a href="${href}">x</a>`
    })

    const link = screen.getByRole('link', { name: 'x' })
    expect(link.getAttribute('href')).toBe(href)
    // No pill of a person or a room: nothing it could name
    expect(link.hasAttribute('data-mention')).toBe(false)
    expect(screen.queryByText(PLACEHOLDER)).toBeNull()
  })

  it('typed in plain text is a link a click raises no error on', async () => {
    await renderBetween({ text: 'see https://matrix.to/#/%40%E0' })
    const errors: string[] = []
    const onError = (event: ErrorEvent): void => {
      errors.push(event.message)
    }
    window.addEventListener('error', onError)

    try {
      fireEvent.click(
        screen.getByRole('link', { name: 'https://matrix.to/#/%40%E0' })
      )
    } finally {
      window.removeEventListener('error', onError)
    }

    expect(errors).toEqual([])
  })
})

describe('a message that fails to render (#1446)', () => {
  it('shows a placeholder in its own row, between the messages around it', async () => {
    await renderBetween({ text: BREAKS })

    const placeholder = screen.getByText(PLACEHOLDER)
    expect(
      comesBefore(screen.getByText('the message before'), placeholder)
    ).toBe(true)
    expect(
      comesBefore(placeholder, screen.getByText('the message after'))
    ).toBe(true)
    expect(screen.getAllByText(PLACEHOLDER)).toHaveLength(1)
  })

  it('leaves the rest of the conversation usable: the composer is there', async () => {
    await renderBetween({ text: BREAKS })

    expect(screen.getByRole('textbox', { name: 'Message' })).toBeTruthy()
    expect(screen.queryByTestId('crash-screen')).toBeNull()
  })
})

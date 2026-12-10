/** @jest-environment jsdom */
// Reply design B, asked by Clément, 2026-11-27: what a message answers is no
// longer inside its bubble. A ghost bubble with the arrow, the quoted author
// in bold and the quoted text stands above it, on every screen, its caption
// for screen readers alone (Clément, 2026-12-02; the name shows again, which
// reverses that part of D861); the name of the sender stays inside.
import { fireEvent, screen, within } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'
import {
  ARROW,
  arrowOf,
  ghostOf,
  hiddenWords,
  nameOf,
  shownWords,
  styleUp
} from '@/test/replyQuote'

import { MessageBubble, type MessageBubbleProps } from './MessageBubble'

const QUOTED = 'Who brings the cake?'
const ANSWER = 'Count me in'

const renderBubble = (props: Partial<MessageBubbleProps> = {}): void => {
  renderWithTheme(
    <MessageBubble
      isOwn={false}
      author="Alice"
      content={ANSWER}
      time="10:31"
      isFirstOfGroup
      {...props}
    />
  )
}

const bubble = (): HTMLElement => screen.getByTestId('message-bubble')
const quote = (): HTMLElement => screen.getByTestId('message-quote')

const isBefore = (first: Node, second: Node): boolean =>
  (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !==
  0

describe.each([
  ['of someone else', false],
  ['of the user', true]
])('a reply %s', (_, isOwn) => {
  const reply = (onClick?: () => void): void => {
    renderBubble({
      isOwn,
      quote: { author: 'Bob', text: QUOTED, ...(onClick ? { onClick } : {}) }
    })
  }

  it('shows what it answers outside its bubble, before it', () => {
    reply()

    expect(within(quote()).getByText(QUOTED)).toBeTruthy()
    expect(quote().textContent).toContain('Bob')
    expect(bubble().contains(quote())).toBe(false)
    expect(quote().contains(bubble())).toBe(false)
    expect(isBefore(quote(), bubble())).toBe(true)
  })

  it('shows the arrow, the quoted author, then the quoted text in the ghost, no caption', () => {
    renderBubble({
      isOwn,
      quote: { author: 'Bob', text: QUOTED, lead: 'Before ', trail: ' after' }
    })

    expect(shownWords(quote())).toBe(`${ARROW} Bob ${QUOTED}`)
    expect(shownWords(ghostOf(quote()))).toBe(`${ARROW} Bob ${QUOTED}`)
    expect(arrowOf(quote()).closest('[aria-hidden="true"]')).not.toBeNull()
  })

  it('says its caption to screen readers, the name in a box of its own', () => {
    renderBubble({
      isOwn,
      quote: { author: 'Bob', text: QUOTED, lead: 'Before ', trail: ' after' }
    })

    expect(hiddenWords(quote())).toBe('Before Bob after')
    expect(
      within(quote())
        .getAllByText('Bob')
        .some(name => name.tagName === 'BDI')
    ).toBe(true)
    expect(quote().textContent.indexOf('Before')).toBeLessThan(
      quote().textContent.indexOf(QUOTED)
    )
  })

  it('keeps nothing of the quoted message inside its bubble', () => {
    reply()

    expect(within(bubble()).getByText(ANSWER)).toBeTruthy()
    expect(bubble().textContent).not.toContain(QUOTED)
    expect(bubble().textContent).not.toContain('Bob')
  })

  it('is one button when it has a click action, reached by keyboard', () => {
    const onClick = jest.fn()
    reply(onClick)

    expect(screen.getAllByTestId('message-quote')).toHaveLength(1)
    const button = screen.getByRole('button', { name: /Who brings the cake/ })
    expect(button).toBe(quote())
    expect(button.textContent).toContain('Bob')
    expect(button.tabIndex).toBe(0)
    expect(within(button).queryByRole('button')).toBeNull()
    expect(bubble().contains(button)).toBe(false)

    fireEvent.click(within(button).getByText(QUOTED))
    fireEvent.click(arrowOf(button))
    expect(onClick).toHaveBeenCalledTimes(2)
  })

  it('is no button without a click action', () => {
    reply()

    expect(
      screen.queryByRole('button', { name: /Who brings the cake/ })
    ).toBeNull()
    expect(bubble().contains(quote())).toBe(false)
  })
})

describe('the quoted author drawn in the ghost', () => {
  const drawn = (author: string): HTMLElement => {
    renderBubble({
      quote: { author, text: QUOTED, lead: 'Reply to ', onClick: jest.fn() }
    })
    return nameOf(quote(), author)
  }

  it('is set apart: weight 600, the quoted text not', () => {
    const name = drawn('Bob')
    const text = within(ghostOf(quote())).getByText(QUOTED)

    expect(styleUp(name, quote(), 'font-weight')).toBe('600')
    expect(styleUp(text, quote(), 'font-weight')).not.toBe('600')
  })

  it('is not read a second time: the caption already says it', () => {
    drawn('Bob')

    expect(
      screen.getByRole('button', {
        name: /^Reply to\s+Bob\s*Who brings the cake\?$/
      })
    ).toBe(quote())
    expect(
      nameOf(quote(), 'Bob').closest('[aria-hidden="true"]')
    ).not.toBeNull()
  })

  it('takes the capital of a name, as the author of a bubble (D209)', () => {
    expect(drawn('bob').closest('.capitalised-name')).not.toBeNull()
  })

  it('leaves a Matrix id as it is (D383)', () => {
    const name = drawn('@bob:example.org')

    expect(name.closest('.capitalised-name')).toBeNull()
    expect(styleUp(name, quote(), 'font-weight')).toBe('600')
  })

  it.each([
    ['Arabic', 'محمد'],
    ['Hebrew', 'דוד']
  ])(
    'keeps its own order in the line when written in %s (bdi)',
    (_, author) => {
      expect(drawn(author).closest('bdi')).not.toBeNull()
    }
  )

  it('goes to the quoted message on a click, as the rest of the ghost', () => {
    const onClick = jest.fn()
    renderBubble({
      quote: { author: 'Bob', text: QUOTED, lead: 'Reply to ', onClick }
    })

    fireEvent.click(nameOf(quote(), 'Bob'))

    expect(onClick).toHaveBeenCalledTimes(1)
  })
})

describe('a reply whose author is not known', () => {
  it('draws no name: the arrow and the text alone', () => {
    renderBubble({
      quote: { author: '', text: QUOTED, lead: 'Reply', trail: '' }
    })

    expect(shownWords(quote())).toBe(`${ARROW} ${QUOTED}`)
    expect(hiddenWords(quote())).toBe('Reply')
  })
})

describe('the name of the sender of a reply', () => {
  it('stays inside the bubble, not with the quote', () => {
    renderBubble({ quote: { author: 'Bob', text: QUOTED } })

    expect(within(bubble()).getByText('Alice')).toBeTruthy()
    expect(within(quote()).queryByText('Alice')).toBeNull()
  })
})

describe('a reply made of emoji only', () => {
  it('keeps what it answers outside its bubble, before it', () => {
    renderBubble({ content: '🎂', quote: { author: 'Bob', text: QUOTED } })

    expect(within(quote()).getByText(QUOTED)).toBeTruthy()
    expect(bubble().contains(quote())).toBe(false)
    expect(isBefore(quote(), bubble())).toBe(true)
  })
})

describe('a message that answers nothing', () => {
  it.each([
    ['no quote', undefined],
    ['a null quote', null]
  ])('shows no quote and no « Reply to » with %s', (_, none) => {
    renderBubble(none === undefined ? {} : { quote: none })

    expect(screen.queryByTestId('message-quote')).toBeNull()
    expect(screen.queryByText(/Reply to/)).toBeNull()
    expect(within(bubble()).getByText('Alice')).toBeTruthy()
    expect(within(bubble()).getByText(ANSWER)).toBeTruthy()
  })
})

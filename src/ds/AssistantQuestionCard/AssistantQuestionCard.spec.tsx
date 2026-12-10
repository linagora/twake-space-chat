/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { entranceOf, transitionsOf } from '@/test/motion'
import { renderWithTheme, themed } from '@/test/renderWithTheme'
import { keepsClearOf } from '@/test/touchScreen'

import { EASE_OUT } from '../motion'
import {
  AssistantQuestionCard,
  AssistantQuestionStack
} from './AssistantQuestionCard'

function renderCard(
  overrides: Partial<Parameters<typeof AssistantQuestionCard>[0]> = {}
): { onAnswer: jest.Mock; onOpen: jest.Mock; onClose: jest.Mock } {
  const handlers = {
    onAnswer: jest.fn(),
    onOpen: jest.fn(),
    onClose: jest.fn()
  }
  renderWithTheme(
    <AssistantQuestionCard
      label="Question from your assistant"
      context="Michel · tomorrow 8:00–8:30"
      title="Call with Michel"
      body="Shall I invite him?"
      yesLabel="Yes"
      noLabel="No"
      openLabel="Open"
      closeLabel="Close"
      moreLabel="More"
      lessLabel="Less"
      isDisabled={false}
      {...handlers}
      {...overrides}
    />
  )
  return handlers
}

describe('AssistantQuestionCard', () => {
  it('offers More / Less only when the text is cut', () => {
    const scrollHeight = jest
      .spyOn(HTMLElement.prototype, 'scrollHeight', 'get')
      .mockReturnValue(100)
    const clientHeight = jest
      .spyOn(HTMLElement.prototype, 'clientHeight', 'get')
      .mockReturnValue(40)
    const onToggleText = jest.fn()
    renderCard({ onToggleText })
    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    expect(onToggleText).toHaveBeenCalledWith(true)
    expect(screen.getByRole('button', { name: 'Less' })).toBeTruthy()
    scrollHeight.mockRestore()
    clientHeight.mockRestore()
  })

  it('has no toggle when the text fits', () => {
    renderCard()
    expect(screen.queryByTestId('question-card-toggle')).toBeNull()
  })

  it('is a region with its context, title and text', () => {
    renderCard()

    const region = screen.getByRole('region', {
      name: 'Question from your assistant'
    })
    expect(region.hasAttribute('aria-live')).toBe(false)
    expect(region.textContent).toContain('Michel · tomorrow 8:00–8:30')
    expect(region.textContent).toContain('Call with Michel')
    expect(region.textContent).toContain('Shall I invite him?')
  })

  it('answers, opens and closes', () => {
    const { onAnswer, onOpen, onClose } = renderCard()

    fireEvent.click(screen.getByRole('button', { name: 'Yes' }))
    fireEvent.click(screen.getByRole('button', { name: 'No' }))
    fireEvent.click(screen.getByRole('button', { name: 'Open' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))

    expect(onAnswer.mock.calls).toEqual([['yes'], ['no']])
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('takes no second answer while one is on its way', () => {
    const { onAnswer } = renderCard({ isDisabled: true })

    fireEvent.click(screen.getByRole('button', { name: 'Yes' }))

    expect(onAnswer).not.toHaveBeenCalled()
  })

  it('leaves the text out when it is hidden', () => {
    renderCard({ body: undefined })

    expect(screen.queryByTestId('question-body')).toBeNull()
  })
})

describe('AssistantQuestionCard keyboard', () => {
  it('closes on Escape from inside the card only', () => {
    const onEscape = jest.fn()
    renderCard({ onEscape })

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onEscape).not.toHaveBeenCalled()
    fireEvent.keyDown(screen.getByRole('button', { name: 'Open' }), {
      key: 'Escape'
    })
    expect(onEscape).toHaveBeenCalledTimes(1)
  })

  it('has no Yes / No without an answer handler', () => {
    renderCard({ onAnswer: undefined })

    expect(screen.queryByRole('button', { name: 'Yes' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Open' })).toBeTruthy()
  })

  it('tells when it went with the focus in it', () => {
    const onClosedWithFocus = jest.fn()
    const { unmount } = renderWithTheme(
      <AssistantQuestionCard
        label="Q"
        title="T"
        yesLabel="Yes"
        noLabel="No"
        openLabel="Open"
        closeLabel="Close"
        moreLabel="More"
        lessLabel="Less"
        isDisabled={false}
        onOpen={jest.fn()}
        onClose={jest.fn()}
        onClosedWithFocus={onClosedWithFocus}
      />
    )
    screen.getByRole('button', { name: 'Open' }).focus()

    unmount()

    expect(onClosedWithFocus).toHaveBeenCalledTimes(1)
  })
})

describe('AssistantQuestionStack', () => {
  it('leaves the cards behind the first to the eye only, and counts the rest', () => {
    renderWithTheme(
      <AssistantQuestionStack moreCount={2} moreLabel="2 more questions">
        {[0, 1].map(depth => (
          <AssistantQuestionCard
            key={depth}
            label="Question"
            title={`Title ${String(depth)}`}
            yesLabel="Yes"
            noLabel="No"
            openLabel="Open"
            closeLabel="Close"
            moreLabel="More"
            lessLabel="Less"
            isDisabled={false}
            depth={depth}
            onAnswer={jest.fn()}
            onOpen={jest.fn()}
            onClose={jest.fn()}
          />
        ))}
      </AssistantQuestionStack>
    )

    const front = screen.getByTestId('assistant-question-card')
    const behind = screen.getByTestId('assistant-question-card-behind')
    expect(front.getAttribute('aria-hidden')).toBeNull()
    expect(behind.getAttribute('aria-hidden')).toBe('true')
    expect(behind.hasAttribute('inert')).toBe(true)
    expect(screen.getByTestId('question-more').textContent).toBe(
      '2 more questions'
    )
  })
})

// A question of the assistant comes from the system, over any screen: it
// arrives from its edge in 200 ms on the curve of the app, and the cards
// behind move back on the same curve (Emil skills audit, D633)
describe('AssistantQuestionCard, its motion', () => {
  const card = (depth: number): ReactElement => (
    <AssistantQuestionCard
      label="Question from your assistant"
      context="Michel · tomorrow 8:00–8:30"
      title="Call with Michel"
      body="Shall I invite him?"
      yesLabel="Yes"
      noLabel="No"
      openLabel="Open"
      closeLabel="Close"
      moreLabel="More"
      lessLabel="Less"
      isDisabled={false}
      depth={depth}
      onAnswer={jest.fn()}
      onOpen={jest.fn()}
      onClose={jest.fn()}
    />
  )

  it('arrives in 200 ms on the curve of the app when a new question shows', () => {
    renderWithTheme(card(0))

    expect(
      entranceOf(
        screen.getByRole('region', { name: 'Question from your assistant' })
      )
    ).toMatchObject({ ms: 200, easing: EASE_OUT })
  })

  it('moves back with the stack on the same 200 ms and the same curve', () => {
    renderWithTheme(card(1))

    const behind = screen.getByTestId('assistant-question-card-behind')
    const moves = transitionsOf(behind).filter(({ property }) =>
      ['transform', 'opacity'].includes(property)
    )
    expect(moves).not.toEqual([])
    moves.forEach(move => {
      expect(move).toMatchObject({ ms: 200, easing: EASE_OUT })
    })
  })

  it('does not arrive again when it comes forward in the stack', () => {
    const view = renderWithTheme(card(1))
    view.rerender(themed(card(0)))

    expect(
      entranceOf(
        screen.getByRole('region', { name: 'Question from your assistant' })
      )
    ).toBeNull()
  })
})

// Need of 2026-12-03 (Emil audit, notch): the cards float 16 px from the top
// and the right of a page drawn under the notch (`viewport-fit=cover`, D634):
// in landscape the right edge of a card, and on a phone its top, went under
// the notch. The stack keeps clear of the insets it is placed against.
describe('AssistantQuestionStack, the notch', () => {
  it.each(['top', 'right'] as const)('keeps clear of the %s inset', side => {
    renderWithTheme(
      <AssistantQuestionStack moreCount={0} moreLabel="More">
        <p>A card</p>
      </AssistantQuestionStack>
    )

    expect(
      keepsClearOf(screen.getByText('A card').parentElement as Element, side)
    ).toBe(true)
  })
})

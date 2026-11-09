/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp } from '@/test/renderInChatApp'

import { PollDialog } from './PollDialog'

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

// The space under an element down to the edge of `frame`: the bottom
// padding of the frame, and the bottom margin and padding of every box that
// closes at the same time as the element (it is the last of its parent).
// jsdom lays nothing out: this reads the styles that make that space
// The spacing of the theme is a CSS variable on the root: « calc(2 *
// var(--twake-spacing)) » is 16 px
const px = (value: string): number => {
  const root = getComputedStyle(document.documentElement)
  const plain = value.replace(/var\((--[\w-]+)\)/g, (_, name: string) =>
    root.getPropertyValue(name).trim()
  )
  const product = /^calc\(([\d.]+) \* ([\d.]+)px\)$/.exec(plain)
  return product
    ? Number(product[1]) * Number(product[2])
    : Number.parseFloat(plain) || 0
}
const spaceBelow = (element: HTMLElement, frame: HTMLElement): number => {
  let space = px(getComputedStyle(frame).paddingBottom)
  let node = element
  while (node !== frame) {
    const style = getComputedStyle(node)
    space += px(style.marginBottom)
    if (node !== element) space += px(style.paddingBottom)
    const parent = node.parentElement
    if (parent?.lastElementChild !== node) return Number.NaN
    node = parent
  }
  return space
}

describe('PollDialog', () => {
  // Report of 2026-11-09 (Bob): « Anonymous votes », the last row, sat on
  // the divider under the form
  it('leaves room between its last row and the divider under the form', () => {
    renderInChatApp(
      <PollDialog
        roomId="!r"
        editing={{
          pollId: '$poll',
          poll: {
            question: 'Lunch?',
            answers: [
              { id: 'a', text: 'Pizza' },
              { id: 'b', text: 'Sushi' }
            ],
            maxSelections: 1,
            isDisclosed: true,
            isAnonymous: false,
            endedAt: null,
            votes: {},
            voters: {},
            totalVotes: 0,
            ownAnswerIds: [],
            canVote: true,
            canEnd: true,
            canEdit: true
          }
        }}
        onClose={jest.fn()}
        onFailed={jest.fn()}
      />,
      new InMemoryChatRepository({})
    )

    // A valid poll: « Anonymous votes » is the last row of the form
    const row = screen
      .getByRole('switch', { name: /poll\.anonymous/ })
      .closest('label')
    if (!row) throw new Error('no row around the switch')
    const form = row.closest<HTMLElement>('.MuiDialogContent-root')
    if (!form) throw new Error('no content around the form')
    // At least one step of the theme, as between the rows above it
    expect(spaceBelow(row, form)).toBeGreaterThanOrEqual(8)
  })
})

/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp } from '@/test/renderInChatApp'
import { spaceBelow } from '@/test/spaceBelow'

import { PollDialog } from './PollDialog'

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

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

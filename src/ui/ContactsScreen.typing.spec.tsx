/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

import { addressBook, renderContactsBook } from '@/test/renderContactsBook'

const avatarDraws = jest.fn()
jest.mock('./useMediaUrl', () => {
  const actual = jest.requireActual<{
    useMediaUrl: (...a: never[]) => unknown
  }>('./useMediaUrl')
  return {
    useMediaUrl: (...args: never[]): unknown => {
      avatarDraws()
      return actual.useMediaUrl(...args)
    }
  }
})
jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useLocation: () => ({ pathname: '/contacts' })
}))
jest.mock('./AppFrame', () => ({ FramedShell: () => null }))

const PEOPLE = 200
jest.setTimeout(90_000)
const book = addressBook(PEOPLE)

async function settle(): Promise<void> {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 20))
  })
}

async function typeInSearch(typed: readonly string[]): Promise<void> {
  const field = screen.getByTestId('contacts-search')
  for (const value of typed) {
    fireEvent.change(field, { target: { value } })
    await settle()
  }
}

beforeEach(() => {
  avatarDraws.mockClear()
})

describe('typing in the search of Contacts (#1356)', () => {
  it('keeps the people who match and marks what was typed', async () => {
    renderContactsBook(book)
    expect(await screen.findAllByTestId('contact')).toHaveLength(PEOPLE)

    await typeInSearch(['P', 'Pe', 'Person', 'Person 1', 'Person 12'])

    await waitFor(() => {
      expect(screen.getAllByTestId('contact')).toHaveLength(10)
    })
    screen.getAllByTestId('contact').forEach((row, i) => {
      expect(row.textContent).toContain(`Person 12${String(i)}`)
    })
    for (const row of screen.getAllByTestId('contact')) {
      const marked = within(row)
        .getAllByTestId('highlight')
        .map(mark => mark.textContent)
      expect(marked).toContain('Person')
    }
  })

  it('does not put back the people who stay on the list', async () => {
    renderContactsBook(book)
    await screen.findAllByTestId('contact')
    const before = new Map(
      screen.getAllByTestId('contact').map(row => [row.textContent, row])
    )

    await typeInSearch(['P', 'Pe', 'Person', 'Person 1'])

    const after = screen.getAllByTestId('contact')
    expect(after).toHaveLength(100)
    for (const row of after) expect(row).toBe(before.get(row.textContent))
  })

  it('does not draw again the avatars of the people who stay', async () => {
    renderContactsBook(book)
    await screen.findAllByTestId('contact')
    await settle()
    avatarDraws.mockClear()

    await typeInSearch(['P', 'Pe', 'Per', 'Pers'])

    expect(screen.getAllByTestId('contact')).toHaveLength(PEOPLE)
    expect(avatarDraws.mock.calls.length).toBeLessThanOrEqual(PEOPLE)
  })
})

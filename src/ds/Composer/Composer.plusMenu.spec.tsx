/** @jest-environment jsdom */
import { fireEvent, screen, within } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'
import { TASKS_GREEN, paintsWithOwnGradient } from '@/test/tasksAppIcon'

import { Composer, type ComposerProps } from './Composer'
import { type ComposerLayout } from './types'

const attachMenu = {
  closeLabel: 'Close',
  searchPlaceholder: 'Type to search',
  noResultsLabel: (query: string) => `No actions found for "${query}"`
}

const spies = (): Record<
  'onAttach' | 'drive' | 'poll' | 'meeting' | 'task',
  jest.Mock
> => ({
  onAttach: jest.fn(),
  drive: jest.fn(),
  poll: jest.fn(),
  meeting: jest.fn(),
  task: jest.fn()
})

const sources = (s: ReturnType<typeof spies>): Partial<ComposerProps> => ({
  onAttach: s.onAttach,
  computerLabel: 'Upload from device',
  computerDescription: 'This device • Attach photos, videos or files',
  drive: {
    label: 'Upload from Twake Drive',
    description: 'Twake Drive • Attach a file from your drive',
    onClick: s.drive
  },
  poll: {
    label: 'Create poll',
    description: 'Polls • Ask a question with options',
    onClick: s.poll
  },
  meeting: {
    label: 'Schedule a meeting',
    description: 'Calendar • Invite participants to an event',
    onClick: s.meeting
  },
  task: {
    label: 'Create task',
    description: 'Tasks • Create a task in this chat',
    onClick: s.task
  }
})

const ROWS = [
  'composer-computer',
  'composer-drive',
  'composer-poll',
  'composer-meeting',
  'composer-task'
]

function renderComposer(
  layout: ComposerLayout,
  props: Partial<ComposerProps> = {}
): void {
  renderWithTheme(
    <Composer
      layout={layout}
      placeholder="Message"
      attachLabel="Attach"
      sendLabel="Send"
      onSend={() => undefined}
      attachMenu={attachMenu}
      {...props}
    />
  )
}

const plus = (): HTMLElement => screen.getByTestId('composer-attach')
const draftField = (): HTMLElement =>
  screen.getByRole('textbox', { name: 'Message' })
const search = (): HTMLElement =>
  screen.getByRole('combobox', { name: 'Type to search' })
const rows = (): HTMLElement[] => screen.queryAllByRole('option')
const rowIds = (): (string | null)[] =>
  rows().map(row => row.getAttribute('data-testid'))
const open = (): void => {
  fireEvent.click(plus())
}
const typeSearch = (value: string): void => {
  fireEvent.change(search(), { target: { value } })
}
const pressOnSearch = (key: string): void => {
  fireEvent.keyDown(search(), { key })
}
const activeId = (): string | null => {
  const id = search().getAttribute('aria-activedescendant')
  return id
    ? (document.getElementById(id)?.getAttribute('data-testid') ?? null)
    : null
}

const typeDraft = (value: string): void => {
  const field = draftField()
  field.focus()
  field.textContent = value
  const node = field.firstChild ?? field
  document
    .getSelection()
    ?.setBaseAndExtent(node, value.length, node, value.length)
  fireEvent.input(field)
}

describe.each<ComposerLayout>(['new', 'compact'])(
  'the « + » menu with search, %s composer',
  layout => {
    const render = (
      props: Partial<ComposerProps> = {}
    ): ReturnType<typeof spies> => {
      const s = spies()
      renderComposer(layout, { ...sources(s), ...props })
      return s
    }

    describe('opening and closing', () => {
      it('opens a panel of actions and turns « + » into a Close button', () => {
        render()
        expect(screen.queryByRole('listbox')).toBeNull()

        open()

        expect(screen.getByRole('listbox')).toBeTruthy()
        expect(plus().getAttribute('aria-label')).toBe('Close')
        expect(screen.queryByRole('button', { name: 'Attach' })).toBeNull()
      })

      it('draws the Close cross at 14 px (Modern) or keeps the 16 px Plus (Compact) while the panel is open', () => {
        render()

        open()

        const size = layout === 'new' ? '14' : '16'
        const icon = plus().querySelector('svg')
        expect(icon?.getAttribute('width')).toBe(size)
        expect(icon?.getAttribute('height')).toBe(size)
      })

      it('closes on a second click on the Close button', () => {
        render()
        open()
        expect(screen.getByRole('listbox')).toBeTruthy()

        fireEvent.click(plus())

        expect(screen.queryByRole('listbox')).toBeNull()
        expect(plus().getAttribute('aria-label')).toBe('Attach')
      })

      it('closes on Escape and gives the focus back to the field', () => {
        render()
        open()

        pressOnSearch('Escape')

        expect(screen.queryByRole('listbox')).toBeNull()
        expect(document.activeElement).toBe(draftField())
      })

      it('puts the focus in the search when it opens', () => {
        render()
        open()
        expect(document.activeElement).toBe(search())
      })
    })

    describe('the rows', () => {
      it('lists the five actions in order, with today’s test ids', () => {
        render()
        open()
        expect(rowIds()).toEqual(ROWS)
      })

      it('shows a title and a « Source • description » subtitle on each row', () => {
        render()
        open()

        const expected: [string, string, string][] = [
          [
            'composer-computer',
            'Upload from device',
            'This device • Attach photos, videos or files'
          ],
          [
            'composer-drive',
            'Upload from Twake Drive',
            'Twake Drive • Attach a file from your drive'
          ],
          [
            'composer-poll',
            'Create poll',
            'Polls • Ask a question with options'
          ],
          [
            'composer-meeting',
            'Schedule a meeting',
            'Calendar • Invite participants to an event'
          ],
          ['composer-task', 'Create task', 'Tasks • Create a task in this chat']
        ]
        for (const [id, title, subtitle] of expected) {
          const row = screen.getByTestId(id)
          expect(within(row).getByText(title)).toBeTruthy()
          expect(within(row).getByText(subtitle)).toBeTruthy()
        }
      })

      it('lists only the sources the app has: never a dead row, no note, video link, document, presentation or spreadsheet', () => {
        const s = spies()
        renderComposer(layout, {
          onAttach: s.onAttach,
          computerLabel: 'Upload from device',
          computerDescription: 'This device • Attach photos, videos or files',
          poll: {
            label: 'Create poll',
            description: 'Polls • Ask a question with options',
            onClick: s.poll
          }
        })
        open()

        expect(rowIds()).toEqual(['composer-computer', 'composer-poll'])
        for (const absent of [
          /note/i,
          /video link/i,
          /document/i,
          /presentation/i,
          /spreadsheet/i
        ])
          expect(screen.queryByText(absent)).toBeNull()
      })

      it('draws the green icon of Twake Tasks on the task row', () => {
        render()
        open()
        expect(screen.getByRole('listbox')).toBeTruthy()
        expect(
          paintsWithOwnGradient(
            screen.getByTestId('composer-task'),
            TASKS_GREEN
          )
        ).toBe(true)
      })

      it('runs the action of a clicked row and closes', () => {
        const s = render()
        open()
        expect(screen.getByRole('listbox')).toBeTruthy()

        fireEvent.click(screen.getByTestId('composer-meeting'))

        expect(s.meeting).toHaveBeenCalledTimes(1)
        expect(screen.queryByRole('listbox')).toBeNull()
      })

      it('opens the picker of the computer from its row', () => {
        const pick = jest.spyOn(HTMLInputElement.prototype, 'click')
        render()
        open()
        expect(screen.getByRole('listbox')).toBeTruthy()

        fireEvent.click(screen.getByTestId('composer-computer'))

        expect(pick).toHaveBeenCalledTimes(1)
        pick.mockRestore()
      })
    })

    describe('the search', () => {
      it('turns the field into the search: « Type to search »', () => {
        render()
        open()
        expect(search().getAttribute('placeholder')).toBe('Type to search')
        expect(search().getAttribute('aria-controls')).toBe(
          screen.getByRole('listbox').id
        )
      })

      it('filters on the title, without regard to case', () => {
        render()
        open()

        typeSearch('POLL')

        expect(rowIds()).toEqual(['composer-poll'])
      })

      it('filters on the subtitle too', () => {
        render()
        open()

        typeSearch('calendar')

        expect(rowIds()).toEqual(['composer-meeting'])
      })

      it('shows the matched part in bold, as typed in the text', () => {
        render()
        open()

        typeSearch('drive')

        const row = screen.getByTestId('composer-drive')
        const marks = Array.from(row.querySelectorAll('mark')).map(
          m => m.textContent
        )
        expect(marks).toEqual(['Drive', 'Drive'])
      })

      it('shows « No actions found for "<q>" » when nothing matches', () => {
        render()
        open()

        typeSearch('zzz')

        expect(rows()).toHaveLength(0)
        expect(screen.getByText('No actions found for "zzz"')).toBeTruthy()
      })

      it('comes back to every row when the search is emptied', () => {
        render()
        open()
        typeSearch('poll')

        typeSearch('')

        expect(rowIds()).toEqual(ROWS)
      })

      it('starts empty the next time it opens', () => {
        render()
        open()
        typeSearch('poll')
        pressOnSearch('Escape')

        open()

        expect((search() as HTMLInputElement).value).toBe('')
        expect(rowIds()).toEqual(ROWS)
      })
    })

    describe('the draft', () => {
      it('keeps the draft typed before opening, and gives it back on Escape', () => {
        const onSend = jest.fn()
        const onTextChange = jest.fn()
        render({ onSend, onTextChange })
        typeDraft('hello')
        onTextChange.mockClear()

        open()
        typeSearch('poll')
        pressOnSearch('Escape')

        expect(draftField().textContent).toBe('hello')
        expect(onSend).not.toHaveBeenCalled()
        expect(onTextChange).not.toHaveBeenCalled()
      })

      it('gives it back on the Close button', () => {
        render()
        typeDraft('hello')
        open()
        typeSearch('task')

        fireEvent.click(plus())

        expect(draftField().textContent).toBe('hello')
      })

      it('gives it back after an action ran', () => {
        const s = render()
        typeDraft('hello')
        open()
        typeSearch('poll')

        fireEvent.click(screen.getByTestId('composer-poll'))

        expect(s.poll).toHaveBeenCalledTimes(1)
        expect(draftField().textContent).toBe('hello')
      })

      it('never sends the search, even on Enter with nothing found', () => {
        const onSend = jest.fn()
        render({ onSend })
        open()
        typeSearch('zzz')

        pressOnSearch('Enter')

        expect(onSend).not.toHaveBeenCalled()
      })
    })

    describe('the keyboard', () => {
      it('starts on the first row', () => {
        render()
        open()
        expect(activeId()).toBe('composer-computer')
        expect(
          screen.getByTestId('composer-computer').getAttribute('aria-selected')
        ).toBe('true')
      })

      it('ArrowDown and ArrowUp move the active row', () => {
        render()
        open()

        pressOnSearch('ArrowDown')
        pressOnSearch('ArrowDown')
        expect(activeId()).toBe('composer-poll')
        expect(
          screen.getByTestId('composer-poll').getAttribute('aria-selected')
        ).toBe('true')
        expect(
          screen.getByTestId('composer-computer').getAttribute('aria-selected')
        ).not.toBe('true')

        pressOnSearch('ArrowUp')
        expect(activeId()).toBe('composer-drive')
      })

      it('moves within the filtered rows', () => {
        render()
        open()
        typeSearch('create')

        expect(rowIds()).toEqual(['composer-poll', 'composer-task'])
        expect(activeId()).toBe('composer-poll')
        pressOnSearch('ArrowDown')
        expect(activeId()).toBe('composer-task')
      })

      it('Enter runs the active row and closes', () => {
        const s = render()
        open()
        pressOnSearch('ArrowDown')
        pressOnSearch('ArrowDown')

        pressOnSearch('Enter')

        expect(s.poll).toHaveBeenCalledTimes(1)
        expect(s.drive).not.toHaveBeenCalled()
        expect(screen.queryByRole('listbox')).toBeNull()
      })

      it('Enter after a search runs the first match', () => {
        const s = render()
        open()
        typeSearch('task')

        pressOnSearch('Enter')

        expect(s.task).toHaveBeenCalledTimes(1)
      })
    })

    describe('a single source', () => {
      it('picks the file at once, without opening the panel', () => {
        const pick = jest.spyOn(HTMLInputElement.prototype, 'click')
        renderComposer(layout, { onAttach: () => undefined })

        open()

        expect(pick).toHaveBeenCalledTimes(1)
        expect(screen.queryByRole('listbox')).toBeNull()
        expect(plus().getAttribute('aria-label')).toBe('Attach')
        pick.mockRestore()
      })
    })
  }
)

describe('the Compact « + » rotates instead of changing icon (design feedback, 2026-12-18)', () => {
  const rotations = (): string[] =>
    [plus(), ...plus().querySelectorAll('*')].map(
      node => getComputedStyle(node).transform
    )
  const transitions = (): string[] =>
    [plus(), ...plus().querySelectorAll('*')].map(
      node => getComputedStyle(node).transition
    )

  it('keeps the same Plus drawing when the menu opens', () => {
    renderComposer('compact', sources(spies()))
    const closed = plus().querySelector('svg')?.innerHTML

    open()

    expect(closed).toBeTruthy()
    expect(plus().querySelector('svg')?.innerHTML).toBe(closed)
  })

  it('turns the icon 45 degrees while open, and not while closed', () => {
    renderComposer('compact', sources(spies()))
    expect(rotations().some(t => t.includes('rotate(45deg)'))).toBe(false)

    open()
    expect(rotations().some(t => t.includes('rotate(45deg)'))).toBe(true)

    open()
    expect(rotations().some(t => t.includes('rotate(45deg)'))).toBe(false)
  })

  it('animates the turn with a transform transition', () => {
    renderComposer('compact', sources(spies()))

    expect(transitions().some(t => t.includes('transform'))).toBe(true)
  })

  it('leaves the Modern « + » alone: no rotation, a Cross when open', () => {
    renderComposer('new', sources(spies()))
    const closed = plus().querySelector('svg')?.innerHTML
    open()

    expect(rotations().some(t => t.includes('rotate'))).toBe(false)
    expect(plus().querySelector('svg')?.innerHTML).not.toBe(closed)
  })
})

/** @jest-environment jsdom */
// Two regressions of the lazy hover toolbar, found by a visual audit
// (2026-12-04): a message with no action reserved the box of a toolbar, and
// the toolbars piled up after right clicks.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

import { aMessage, aRoom } from '@/test/builders'
import { hoverOn, present } from '@/test/engageMessage'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { MessageItem } from './MessageItem'
import { type MessageActions } from './useMessageActions'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: { emoji?: string }) =>
      key === 'chat.react' ? `React with ${String(params?.emoji)}` : key,
    lang: 'en'
  })
}))

const ROOM = '!r'

beforeEach(() => {
  stubMediaBrowser()
})

const actions = (): MessageActions => ({
  onReply: jest.fn(),
  onCopyLink: jest.fn(),
  onReact: jest.fn(),
  onRetry: jest.fn(),
  onDiscard: jest.fn(),
  isPinned: false,
  save: { isSaved: false, onToggle: jest.fn() }
})

function render(
  messages: ReturnType<typeof aMessage>[],
  withActions = true,
  selection?: { isChecked: boolean; onToggle: () => void }
): void {
  renderInChatApp(
    <>
      {messages.map(message => (
        <MessageItem
          key={message.id}
          roomId={ROOM}
          message={message}
          isFirstOfGroup
          isLastOfGroup
          actions={withActions ? actions() : undefined}
          selection={selection}
        />
      ))}
      <button>Elsewhere</button>
    </>,
    new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM })],
      messages: { [ROOM]: messages }
    })
  )
}

const rows = (): HTMLElement[] =>
  Array.from(document.querySelectorAll<HTMLElement>('[data-message]'))

describe('a message that takes no action keeps the slot it had before the lazy toolbar', () => {
  // Only the geometry (375 px: the time wrapped on a deleted message) proves
  // the symptom; jsdom has no layout, so the structural cause is tested: the
  // slot holds nothing, no idle box of the width of three buttons.
  const cases: [string, () => void][] = [
    [
      'deleted',
      () => {
        render([aMessage({ id: '$d', text: 'gone', notice: 'deleted' })])
      }
    ],
    [
      'still sending',
      () => {
        render([aMessage({ id: '$s', text: 'wait', sendStatus: 'sending' })])
      }
    ],
    [
      'failed',
      () => {
        render([aMessage({ id: '$f', text: 'oops', sendStatus: 'failed' })])
      }
    ],
    [
      'given no actions',
      () => {
        render([aMessage({ id: '$n', text: 'plain' })], false)
      }
    ],
    [
      'in selection mode',
      () => {
        render([aMessage({ id: '$c', text: 'pick me' })], true, {
          isChecked: false,
          onToggle: jest.fn()
        })
      }
    ]
  ]
  it.each(cases)('a message %s has an empty toolbar slot', (_name, draw) => {
    draw()

    const slot = document.querySelector('[data-message-toolbar]')
    // A slot, as on main, or none at all: never one filled with an idle box
    expect(slot?.childElementCount ?? 0).toBe(0)
  })
})

describe('right clicks do not pile toolbars up', () => {
  it('after a right click on each of three messages, menus closed and the pointer and focus elsewhere, no message holds toolbar buttons', () => {
    render(
      ['a', 'b', 'c'].map((id, index) =>
        aMessage({ id: `$${id}`, text: `message ${id}`, sentAt: index + 1 })
      )
    )

    for (const index of [0, 1, 2]) {
      fireEvent.contextMenu(present(rows()[index]), {
        button: 2,
        clientX: 100,
        clientY: 100
      })
      expect(screen.getByRole('menu', { name: 'chat.actions' })).not.toBeNull()
      act(() => {
        fireEvent.keyDown(document.activeElement ?? document.body, {
          key: 'Escape'
        })
      })
      act(() => {
        screen.getByRole('button', { name: 'Elsewhere' }).focus()
      })
      expect(screen.queryByRole('menu')).toBeNull()
    }

    expect(
      screen.queryAllByRole('button', { name: 'chat.reply', hidden: true })
    ).toEqual([])
    expect(
      screen.queryAllByRole('button', { name: 'chat.actions', hidden: true })
    ).toEqual([])
  })
})

describe('a menu that closes with its focus inside leaves no toolbar behind', () => {
  const toolbarButtons = (): HTMLElement[] =>
    screen.queryAllByRole('button', { name: 'chat.reply', hidden: true })
  const openByRightClick = (row: HTMLElement): void => {
    fireEvent.contextMenu(row, { button: 2, clientX: 100, clientY: 100 })
  }
  const openByDots = (row: HTMLElement): void => {
    hoverOn(present(row.querySelector<HTMLElement>('[data-message-hover]')))
    fireEvent.click(within(row).getByTestId('message-more'))
  }
  const closeByEscape = (): void => {
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: 'Escape'
    })
  }
  // The backdrop of the menu: a click outside it
  const closeByClickOutside = (): void => {
    const backdrop = document.querySelector('.MuiBackdrop-root')
    fireEvent.click(present(backdrop))
  }
  const three = (): ReturnType<typeof aMessage>[] =>
    ['a', 'b', 'c'].map((id, index) =>
      aMessage({ id: `$${id}`, text: `message ${id}`, sentAt: index + 1 })
    )
  const opens: [string, (row: HTMLElement) => void][] = [
    ['a right click', openByRightClick],
    ['the « … » button', openByDots]
  ]
  const closes: [string, () => void][] = [
    ['Escape', closeByEscape],
    ['a click outside', closeByClickOutside]
  ]

  for (const [openName, open] of opens)
    for (const [closeName, close] of closes)
      it(`menu opened by ${openName}, closed by ${closeName}: focus was in the menu, and no message keeps its toolbar`, async () => {
        render(three())

        for (const index of [0, 1, 2]) {
          open(present(rows()[index]))
          await screen.findByRole('menu')
          // The focus really went into the menu (its quick reaction), as in a browser
          const popover = present(document.querySelector('.MuiPopover-root'))
          await waitFor(() => {
            expect(popover.contains(document.activeElement)).toBe(true)
          })
          act(() => {
            close()
          })
          await waitFor(() => {
            expect(screen.queryByRole('menu')).toBeNull()
          })
          // No blur or focusout is sent to the row by hand: the menu left with its focus
        }

        expect(toolbarButtons()).toEqual([])
        expect(
          screen.queryAllByRole('button', {
            name: 'chat.actions',
            hidden: true
          })
        ).toEqual([])
      })

  it('while the menu is open, the toolbar of its message stays', async () => {
    render(three())
    openByRightClick(present(rows()[1]))
    await screen.findByRole('menu')

    expect(toolbarButtons()).toHaveLength(1)
  })

  it('the keyboard focus on the row itself still mounts its toolbar', () => {
    render(three())

    act(() => {
      present(rows()[2]).focus()
    })

    expect(toolbarButtons()).toHaveLength(1)
  })
})

describe('a finger on a message finds its toolbar without any hover before', () => {
  it('a touch on a message mounts its toolbar', () => {
    render([aMessage({ id: '$t', text: 'touch me' })])

    fireEvent.pointerDown(present(rows()[0]), { pointerType: 'touch' })
    expect(screen.getAllByRole('button', { name: 'chat.reply' })).toHaveLength(
      1
    )
  })
})

// What Chromium sends (measured, prod build): the lazy mount puts the real
// toolbar under the pointer; moving to another message then gives `pointerover`
// (bubbling) on the new target whose relatedTarget is a button of the old
// toolbar, the non-bubbling `pointerenter` on the new row, the non-bubbling
// `pointerleave` on the old row, and NO `pointerout` at all. Same for the
// mouse twins. Raw events only: nothing here adds a pointerout.
describe('the pointer moves from a message to another, the browser sends no pointerout', () => {
  const hoverTarget = (row: HTMLElement): HTMLElement =>
    present(row.querySelector<HTMLElement>('[data-message-hover]'))
  const holders = (): HTMLElement[] =>
    rows().filter(
      row =>
        within(row).queryAllByRole('button', {
          name: 'chat.reply',
          hidden: true
        }).length > 0
    )
  // The element under the pointer: the toolbar button when there is one
  const toolbarButtonOf = (row: HTMLElement): HTMLElement =>
    within(row).queryAllByRole('button', {
      name: 'chat.reply',
      hidden: true
    })[0] ?? hoverTarget(row)
  const send = (
    target: EventTarget,
    type: string,
    bubbles: boolean,
    relatedTarget: EventTarget | null
  ): void => {
    act(() => {
      target.dispatchEvent(
        new MouseEvent(type, { bubbles, cancelable: true, relatedTarget })
      )
    })
  }
  // A -> B, as Chromium: over (bubbles) + enter on B, leave on A, no out
  const moveTo = (
    from: HTMLElement,
    destination: HTMLElement,
    destinationRow: HTMLElement | null
  ): void => {
    const origin = toolbarButtonOf(from)
    for (const kind of ['pointer', 'mouse']) {
      send(destination, `${kind}over`, true, origin)
      if (destinationRow !== null)
        send(destinationRow, `${kind}enter`, false, origin)
      send(from, `${kind}leave`, false, destination)
    }
  }
  const four = (): ReturnType<typeof aMessage>[] =>
    ['a', 'b', 'c', 'd'].map((id, index) =>
      aMessage({ id: `$${id}`, text: `message ${id}`, sentAt: index + 1 })
    )

  it('A loses its toolbar and B gets one', () => {
    render(four())
    const [a, b] = rows()
    hoverOn(hoverTarget(present(a)))
    expect(holders()).toHaveLength(1)

    moveTo(present(a), hoverTarget(present(b)), present(b))
    // B's own mount, as the browser's over/enter on it asks
    expect(
      within(present(a)).queryAllByRole('button', {
        name: 'chat.reply',
        hidden: true
      })
    ).toEqual([])
    expect(
      within(present(b)).queryAllByRole('button', {
        name: 'chat.reply',
        hidden: true
      }).length
    ).toBeGreaterThan(0)
  })

  it('over four messages, at most one holds toolbar buttons at each step', () => {
    render(four())
    const all = rows()
    hoverOn(hoverTarget(present(all[0])))
    expect(holders()).toEqual([all[0]])

    for (const index of [1, 2, 3]) {
      moveTo(
        present(all[index - 1]),
        hoverTarget(present(all[index])),
        present(all[index])
      )
      // B holds it, A no longer: one holder, the message under the pointer
      expect(holders()).toEqual([all[index]])
    }
  })

  it('the pointer leaving the last message for the page leaves no toolbar', () => {
    render(four())
    const all = rows()
    hoverOn(hoverTarget(present(all[0])))
    moveTo(present(all[0]), hoverTarget(present(all[1])), present(all[1]))
    // Out onto an element outside the messages: no row to enter
    moveTo(
      present(all[1]),
      screen.getByRole('button', { name: 'Elsewhere' }),
      null
    )

    expect(holders()).toEqual([])
  })
})

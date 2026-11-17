/** @jest-environment jsdom */
// Issue #1033: on a phone the side panel (room info, its media tabs) covers
// the whole viewport, edge to edge, instead of sitting in the frame under the
// app bar. Above 769 px nothing changes (D192, D220).
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { ChatShell } from './ChatShell'

const labels = {
  start: 'Conversations',
  main: 'Conversation',
  end: 'Details',
  bottomBar: 'Sections'
}

/** A phone: only the `max-width` queries match. */
function setViewport(kind: 'phone' | 'desktop'): void {
  window.matchMedia = jest.fn().mockImplementation((query: string) => ({
    matches:
      kind === 'phone' &&
      query.includes('max-width') &&
      !query.includes('min-width'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined
  }))
}

// jsdom lays nothing out: every element counts as shown
beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
    configurable: true,
    get(this: HTMLElement) {
      return this.parentNode
    }
  })
})

function renderShell(onEndClose = jest.fn()): jest.Mock {
  renderWithTheme(
    <ChatShell
      labels={labels}
      narrowPane="end"
      appBar={<header>bar</header>}
      bottomBar={<span>rail</span>}
      start={<span>list</span>}
      main={<button type="button">Write a message</button>}
      end={
        <div>
          <button type="button" onClick={onEndClose}>
            Close details
          </button>
          <p>Media</p>
        </div>
      }
      onEndClose={onEndClose}
    />
  )
  return onEndClose
}

/**
 * What the style sheets give an element, the rules of a phone included and
 * those of a wider screen left out, later rules over earlier ones.
 */
function phoneStyle(root: Element): Map<string, string> {
  const declared = new Map<string, string>()
  const matches = (el: Element, selector: string): boolean => {
    try {
      return el.matches(selector)
    } catch {
      return false
    }
  }
  const visit = (rules: CSSRuleList): void => {
    for (const rule of Array.from(rules)) {
      if ('media' in rule) {
        const media = (rule as CSSMediaRule).media.mediaText
        const isPhone =
          media.includes('max-width') && !media.includes('min-width')
        if (isPhone || media === '' || media === 'all') {
          visit((rule as CSSMediaRule).cssRules)
        }
      } else if ('selectorText' in rule) {
        const { selectorText, style } = rule as CSSStyleRule
        const where = matches(root, selectorText)
          ? 'pane'
          : Array.from(root.querySelectorAll('*')).some(el =>
                matches(el, selectorText)
              )
            ? 'inner'
            : null
        if (where === null) continue
        for (const name of Array.from(style)) {
          declared.set(`${where}:${name}`, style.getPropertyValue(name))
        }
      }
    }
  }
  for (const sheet of Array.from(document.styleSheets)) visit(sheet.cssRules)
  return declared
}

const isZero = (value: string | undefined): boolean =>
  value === '0' || value === '0px'

const isBehindPanel = (element: Element): boolean =>
  element.closest('[inert],[aria-hidden="true"]') !== null

describe('ChatShell, side panel on a phone', () => {
  it('shows the details as a modal dialog named after them', () => {
    setViewport('phone')
    renderShell()

    const panel = screen.getByRole('dialog', { name: 'Details' })

    expect(panel.getAttribute('aria-modal')).toBe('true')
    expect(screen.getByRole('button', { name: 'Close details' })).toBeTruthy()
  })

  it('covers the viewport from edge to edge, over the app bar', () => {
    setViewport('phone')
    renderShell()
    const panel = screen.getByLabelText('Details')

    const style = phoneStyle(panel)

    expect(style.get('pane:position')).toBe('fixed')
    const inset = style.get('pane:inset')
    for (const side of ['top', 'right', 'bottom', 'left']) {
      expect(isZero(inset) || isZero(style.get(`pane:${side}`))).toBe(true)
    }
  })

  it('keeps the content out of the notch and the home bar', () => {
    setViewport('phone')
    renderShell()
    const panel = screen.getByLabelText('Details')

    const declared = Array.from(phoneStyle(panel).values()).join(' ')

    expect(declared).toContain('env(safe-area-inset-top')
    expect(declared).toContain('env(safe-area-inset-bottom')
    expect(declared).toContain('env(safe-area-inset-left')
    expect(declared).toContain('env(safe-area-inset-right')
  })

  it('scrolls on its own, never the page behind', () => {
    setViewport('phone')
    renderShell()
    const panel = screen.getByLabelText('Details')

    const style = phoneStyle(panel)

    expect(['auto', 'scroll']).toContain(style.get('pane:overflow-y'))
  })

  it('hides the conversation, the list and the bars from the keyboard and screen readers', () => {
    setViewport('phone')
    renderShell()

    expect(isBehindPanel(screen.getByTestId('app-bar-region'))).toBe(true)
    expect(
      isBehindPanel(
        screen.getByRole('button', { name: 'Write a message', hidden: true })
      )
    ).toBe(true)
    expect(
      isBehindPanel(screen.getByRole('button', { name: 'Close details' }))
    ).toBe(false)
  })

  it('closes on Escape, as a dialog does', () => {
    setViewport('phone')
    const onEndClose = renderShell()

    fireEvent.keyDown(screen.getByRole('button', { name: 'Close details' }), {
      key: 'Escape'
    })

    expect(onEndClose).toHaveBeenCalledTimes(1)
  })
})

describe('ChatShell, side panel on a desktop', () => {
  it('stays a complementary column beside the conversation, not a dialog', () => {
    setViewport('desktop')
    renderWithTheme(
      <ChatShell
        labels={labels}
        main={<span>chat</span>}
        end={<span>details</span>}
      />
    )

    expect(screen.getByRole('complementary', { name: 'Details' })).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('main')).toBeTruthy()
  })
})

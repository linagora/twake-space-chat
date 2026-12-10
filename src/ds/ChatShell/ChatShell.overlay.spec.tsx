/** @jest-environment jsdom */
// Issue #1033, inside Twake Space (/embed/): `position: fixed` is relative to
// the frame of Chat, which sits under the top bar of Space. On a phone the
// side panel is therefore drawn on the overlay page of Chat, which Space
// makes full while a modal is open (OverlayPortal, D111). Without an overlay
// (standalone) or above 769 px nothing changes.
import { fireEvent, render, within } from '@testing-library/react'
import { type ReactElement } from 'react'

import {
  SpaceOverlayProvider,
  TwakeMuiThemeProvider
} from '@linagora/twake-mui'

import { themed } from '@/test/renderWithTheme'

import { ChatShell } from './ChatShell'

const labels = {
  start: 'Conversations',
  main: 'Conversation',
  end: 'Details',
  bottomBar: 'Sections'
}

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

/** The overlay page of Chat: the body of another document, connected. */
function connectedOverlay(): {
  body: HTMLElement
  overlay: {
    getStatus: () => 'connected'
    getBody: () => HTMLElement
    subscribe: () => () => void
  }
} {
  const body = document.implementation.createHTMLDocument('overlay').body
  document.body.appendChild(body.ownerDocument.documentElement) // keeps it reachable
  return {
    body,
    overlay: {
      getStatus: () => 'connected',
      getBody: () => body,
      subscribe: () => () => undefined
    }
  }
}

function shell(onEndClose: () => void): ReactElement {
  return (
    <ChatShell
      labels={labels}
      narrowPane="end"
      appBar={<header>bar</header>}
      bottomBar={<span>rail</span>}
      start={<span>list</span>}
      main={<button type="button">Write a message</button>}
      end={
        <div>
          <h2 tabIndex={-1}>Room info</h2>
          <button type="button" onClick={onEndClose}>
            Close details
          </button>
        </div>
      }
      onEndClose={onEndClose}
    />
  )
}

function renderInSpace(onEndClose = jest.fn()): {
  body: HTMLElement
  onEndClose: jest.Mock
  shellRoot: HTMLElement
} {
  const { body, overlay } = connectedOverlay()
  const { container } = render(
    themed(
      <SpaceOverlayProvider overlay={overlay}>
        {shell(onEndClose)}
      </SpaceOverlayProvider>
    )
  )
  return { body, onEndClose, shellRoot: container }
}

/** The declarations of the phone rules that reach an element. */
function phoneDeclarations(root: Element): Map<string, string> {
  const declared = new Map<string, string>()
  const visit = (rules: CSSRuleList): void => {
    for (const rule of Array.from(rules)) {
      if ('media' in rule) {
        const media = (rule as CSSMediaRule).media.mediaText
        if (
          (media.includes('max-width') && !media.includes('min-width')) ||
          media === '' ||
          media === 'all'
        ) {
          visit((rule as CSSMediaRule).cssRules)
        }
      } else if ('selectorText' in rule) {
        const { selectorText, style } = rule as CSSStyleRule
        let hit: boolean
        try {
          hit = root.matches(selectorText)
        } catch {
          continue
        }
        if (!hit) continue
        for (const name of Array.from(style)) {
          declared.set(name, style.getPropertyValue(name))
        }
      }
    }
  }
  for (const sheet of Array.from(document.styleSheets)) visit(sheet.cssRules)
  return declared
}

describe('ChatShell, side panel on a phone inside Twake Space', () => {
  it('draws the details on the overlay page, not inside the frame', () => {
    setViewport('phone')
    const { body, shellRoot } = renderInSpace()

    expect(within(body).getByRole('dialog', { name: 'Details' })).toBeTruthy()
    expect(
      within(shellRoot).queryByRole('dialog', { name: 'Details', hidden: true })
    ).toBeNull()
    expect(
      within(body).getByRole('button', { name: 'Close details' })
    ).toBeTruthy()
  })

  it('stays a modal dialog covering the whole viewport', () => {
    setViewport('phone')
    const { body } = renderInSpace()
    const panel = within(body).getByRole('dialog', { name: 'Details' })

    const style = phoneDeclarations(panel)

    expect(panel.getAttribute('aria-modal')).toBe('true')
    expect(style.get('position')).toBe('fixed')
    const inset = style.get('inset')
    for (const side of ['top', 'right', 'bottom', 'left']) {
      const value = inset ?? style.get(side)
      expect(['0', '0px']).toContain(value)
    }
  })

  it('leaves the conversation, the list and the bars out of reach', () => {
    setViewport('phone')
    const { shellRoot } = renderInSpace()

    expect(
      within(shellRoot)
        .getByRole('button', { name: 'Write a message', hidden: true })
        .closest('[inert],[aria-hidden="true"]')
    ).not.toBeNull()
  })

  it('closes on Escape pressed in the panel', () => {
    setViewport('phone')
    const { body, onEndClose } = renderInSpace()

    fireEvent.keyDown(
      within(body).getByRole('button', { name: 'Close details' }),
      {
        key: 'Escape'
      }
    )

    expect(onEndClose).toHaveBeenCalledTimes(1)
  })

  it('closes with its close button', () => {
    setViewport('phone')
    const { body, onEndClose } = renderInSpace()

    fireEvent.click(within(body).getByRole('button', { name: 'Close details' }))

    expect(onEndClose).toHaveBeenCalledTimes(1)
  })

  it('moves the focus into the panel when it opens', () => {
    setViewport('phone')
    const { body } = renderInSpace()
    const panel = within(body).getByRole('dialog', { name: 'Details' })

    expect(panel.contains(body.ownerDocument.activeElement)).toBe(true)
  })
})

describe('ChatShell, side panel without an overlay or on a desktop', () => {
  it('stays in place in the frame when there is no overlay (standalone)', () => {
    setViewport('phone')
    const { container } = render(
      themed(
        <SpaceOverlayProvider overlay={null}>
          {shell(jest.fn())}
        </SpaceOverlayProvider>
      )
    )

    expect(
      within(container).getByRole('dialog', { name: 'Details' })
    ).toBeTruthy()
  })

  it('stays a column beside the conversation on a desktop, overlay or not', () => {
    setViewport('desktop')
    const { body, shellRoot } = renderInSpace()

    expect(
      within(shellRoot).getByRole('complementary', { name: 'Details' })
    ).toBeTruthy()
    expect(within(body).queryByRole('dialog')).toBeNull()
    expect(within(body).queryByRole('complementary')).toBeNull()
  })
})

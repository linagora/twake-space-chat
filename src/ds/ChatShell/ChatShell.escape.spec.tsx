/** @jest-environment jsdom */
// Issue #1351 (D762), D220: the side pane that floats over the conversation
// closes on Escape, and one Escape closes one thing, the innermost first. A
// menu or a dialog over the pane takes the key before it; so do the windows
// that float over the page and are dialogs of their own (the call window,
// D571; the corner player of a video, D300), as they did before #1351.
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { useState, type ReactElement } from 'react'

import {
  Button,
  Dialog,
  DialogTitle,
  Menu,
  MenuItem
} from '@linagora/twake-mui'

import { renderWithTheme } from '@/test/renderWithTheme'
import { setShellViewport } from '@/test/shellViewport'

import { ChatShell } from './ChatShell'
import { CallWindow } from '../CallWindow/CallWindow'
import { MiniPlayer, setMiniVideo } from '../VideoPreview/MiniPlayer'

// A machine under load: the menus and dialogs leave after a transition
jest.setTimeout(60_000)
const SOON = { timeout: 20_000 }

// Safari's only sign of a composition on that key (WebKit bug 165004)
const SAFARI_COMPOSITION = { keyCode: 229 }

const labels = {
  start: 'Conversations',
  main: 'Conversation',
  end: 'Details',
  bottomBar: 'Sections'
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

afterEach(() => {
  act(() => {
    setMiniVideo(null)
  })
})

/** What the side pane holds: a field, a menu and a dialog of its own. */
function Details(): ReactElement {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [isAsking, setIsAsking] = useState(false)
  return (
    <div>
      <input aria-label="Search the details" />
      <Button
        onClick={event => {
          setAnchor(event.currentTarget)
        }}
      >
        More
      </Button>
      <Menu
        anchorEl={anchor}
        open={anchor !== null}
        onClose={() => {
          setAnchor(null)
        }}
      >
        <MenuItem>Mute</MenuItem>
      </Menu>
      <Button
        onClick={() => {
          setIsAsking(true)
        }}
      >
        Leave room
      </Button>
      <Dialog
        open={isAsking}
        onClose={() => {
          setIsAsking(false)
        }}
      >
        <DialogTitle>Leave this room?</DialogTitle>
        <Button>Leave</Button>
      </Dialog>
    </div>
  )
}

/** The frame with its side pane open, which `onEndClose` really closes. */
function Screen(): ReactElement {
  const [hasDetails, setHasDetails] = useState(true)
  return (
    <>
      <ChatShell
        labels={labels}
        start={<span>list</span>}
        main={<input aria-label="Write a message" />}
        end={hasDetails ? <Details /> : undefined}
        onEndClose={() => {
          setHasDetails(false)
        }}
      />
      {/* Over every screen of the frame, outside it, as FloatingCall and the
          corner player are */}
      <CallWindow
        title="Call in General"
        menuLabel="Move and resize"
        menuIcon={<span />}
        actions={[
          {
            id: 'expand',
            label: 'Full screen',
            icon: <span />,
            onClick: () => undefined
          }
        ]}
        rect={{ x: 100, y: 100, width: 420, height: 340 }}
        onDrag={({ from }) => from}
        onDone={() => undefined}
      >
        <button type="button">Mute the microphone</button>
      </CallWindow>
      <MiniPlayer />
    </>
  )
}

const details = (): HTMLElement | null =>
  screen.queryByRole('complementary', { name: 'Details' })

/** Escape, where the keyboard is. */
function pressEscape(init: KeyboardEventInit = {}): void {
  fireEvent.keyDown(document.activeElement ?? document.body, {
    key: 'Escape',
    ...init
  })
}

function focus(element: HTMLElement): void {
  act(() => {
    element.focus()
  })
  expect(document.activeElement).toBe(element)
}

describe('Escape with the side pane floating over the conversation (D220)', () => {
  beforeEach(() => {
    setShellViewport('floating')
  })

  it('closes the pane from the conversation it covers', () => {
    renderWithTheme(<Screen />)
    focus(screen.getByRole('textbox', { name: 'Write a message' }))

    pressEscape()

    expect(details()).toBeNull()
  })

  it('closes the pane from inside the pane', () => {
    renderWithTheme(<Screen />)
    focus(screen.getByRole('textbox', { name: 'Search the details' }))

    pressEscape()

    expect(details()).toBeNull()
  })

  it('keeps the pane during an IME composition: that Escape drops the candidates', () => {
    renderWithTheme(<Screen />)
    focus(screen.getByRole('textbox', { name: 'Write a message' }))

    pressEscape({ isComposing: true })
    pressEscape(SAFARI_COMPOSITION)

    expect(details()).not.toBeNull()
  })

  it('keeps the pane when the field already used the key', () => {
    renderWithTheme(<Screen />)
    const field = screen.getByRole('textbox', { name: 'Write a message' })
    field.addEventListener('keydown', event => {
      event.preventDefault()
    })
    focus(field)

    pressEscape()

    expect(details()).not.toBeNull()
  })

  it('closes a menu opened over the pane first, then the pane', async () => {
    renderWithTheme(<Screen />)
    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    focus(screen.getByRole('menuitem', { name: 'Mute' }))

    pressEscape()

    await waitFor(() => {
      expect(screen.queryByRole('menu')).toBeNull()
    }, SOON)
    expect(details()).not.toBeNull()

    focus(screen.getByRole('button', { name: 'More' }))
    pressEscape()

    expect(details()).toBeNull()
  })

  it('closes a dialog opened over the pane first, then the pane', async () => {
    renderWithTheme(<Screen />)
    fireEvent.click(screen.getByRole('button', { name: 'Leave room' }))
    focus(screen.getByRole('button', { name: 'Leave' }))

    pressEscape()

    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: 'Leave this room?' })
      ).toBeNull()
    }, SOON)
    expect(details()).not.toBeNull()

    focus(screen.getByRole('button', { name: 'Leave room' }))
    pressEscape()

    expect(details()).toBeNull()
  })

  describe('pressed inside the window of a call (D571)', () => {
    it('closes neither the pane nor the call window', () => {
      renderWithTheme(<Screen />)
      focus(screen.getByRole('button', { name: 'Mute the microphone' }))

      pressEscape()

      expect(details()).not.toBeNull()
      expect(
        screen.getByRole('dialog', { name: 'Call in General' })
      ).toBeTruthy()
      expect(
        screen.getByRole('button', { name: 'Mute the microphone' })
      ).toBeTruthy()
    })

    it('closes the menu of the call window alone', async () => {
      renderWithTheme(<Screen />)
      fireEvent.click(screen.getByRole('button', { name: 'Move and resize' }))
      focus(screen.getByRole('menuitem', { name: 'Full screen' }))

      pressEscape()

      await waitFor(() => {
        expect(screen.queryByRole('menu')).toBeNull()
      }, SOON)
      expect(details()).not.toBeNull()
      expect(
        screen.getByRole('dialog', { name: 'Call in General' })
      ).toBeTruthy()
    })
  })

  it('closes neither the pane nor the corner player of a video when pressed in that player (D300)', () => {
    renderWithTheme(<Screen />)
    act(() => {
      setMiniVideo({
        src: 'blob:video',
        label: 'holiday.mp4',
        ratio: 16 / 9,
        time: 0,
        playing: false,
        closeLabel: 'Back to the message'
      })
    })
    focus(screen.getByRole('button', { name: 'Back to the message' }))

    pressEscape()

    expect(details()).not.toBeNull()
    expect(screen.getByRole('dialog', { name: 'holiday.mp4' })).toBeTruthy()
  })
})

describe('Escape with the side pane docked beside the conversation', () => {
  it('keeps the pane: it covers nothing', () => {
    setShellViewport('docked')
    renderWithTheme(<Screen />)
    focus(screen.getByRole('textbox', { name: 'Write a message' }))

    pressEscape()

    expect(details()).not.toBeNull()
  })
})

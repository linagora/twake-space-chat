/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  type BoundFunctions,
  type queries,
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from '@testing-library/react'
import { useState, type ReactElement, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import {
  Button,
  Checkbox,
  Dialog,
  Radio,
  SpaceOverlayProvider,
  Switch,
  TwakeMuiThemeProvider,
  overlayThemeOptions
} from '@linagora/twake-mui'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { ACCESSIBLE_THEME, withThemeOptions } from '@/app/theme'
import { CallWindow } from '@/ds/CallWindow/CallWindow'
import {
  FloatingWindow,
  FloatingWindowStack
} from '@/ds/FloatingWindow/FloatingWindow'
import { ReactionChips } from '@/ds/ReactionChips/ReactionChips'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'

import { PageViews } from './AnalyticsConsentBar'
import { ChatAppProvider } from './chatAppContext'

/*
 * Need of 2026-11-09 (Clément): « every feature, button, choice of
 * personalisation, action and page viewed is tracked ». What `PageViews`
 * reports of the choices made (`checked`), of the dialogs seen (`dialog_left`)
 * and of what happens on the overlay of Twake Space (D111).
 */

// react-router ships as ES modules only
let mockPath = '/rooms/!a:hs'
jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: mockPath, search: '', key: 'k' })
}))

type Sent = Record<string, unknown> & { name: string }

/** The overlay of Twake Space, connected, on the body of another document. */
interface Overlay {
  getStatus: () => 'connecting' | 'connected'
  getBody: () => HTMLElement | null
  subscribe: (listener: () => void) => () => void
}

function renderTracked(
  ui: ReactNode,
  overlay: Overlay | null = null
): { sent: () => Sent[]; named: (name: string) => Sent[] } {
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics
  })
  const theme =
    overlay === null
      ? ACCESSIBLE_THEME
      : withThemeOptions(ACCESSIBLE_THEME, overlayThemeOptions(overlay))
  render(
    <TwakeMuiThemeProvider themeOptions={theme}>
      <SpaceOverlayProvider overlay={overlay}>
        <QueryClientProvider client={new QueryClient()}>
          <ChatAppProvider
            value={{ app, accountKey: '@a:hs', userId: '@a:hs' }}
          >
            <PageViews />
            {ui}
          </ChatAppProvider>
        </QueryClientProvider>
      </SpaceOverlayProvider>
    </TwakeMuiThemeProvider>
  )
  const sent = (): Sent[] => analytics.events.map(event => ({ ...event }))
  return { sent, named: name => sent().filter(event => event.name === name) }
}

/** The clock of `PageViews`: `performance.now`, set by each test. */
function clockAt(): (ms: number) => void {
  let now = 0
  jest.spyOn(performance, 'now').mockImplementation(() => now)
  return ms => {
    now = ms
  }
}

function setHidden(isHidden: boolean): void {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => (isHidden ? 'hidden' : 'visible')
  })
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
}

/** Lets the observers of the page see what was added or removed. */
const settle = (): Promise<void> => act(() => Promise.resolve())

afterEach(() => {
  // The clock of a test never runs into the next
  jest.restoreAllMocks()
})

beforeEach(() => {
  mockPath = '/rooms/!a:hs'
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => 'visible'
  })
})

describe('the choice a click makes', () => {
  function Choices(): ReactElement {
    const [isOn, setOn] = useState(false)
    const [isTicked, setTicked] = useState(true)
    const [isAria, setAria] = useState(false)
    const [isMuted, setMuted] = useState(true)
    const [size, setSize] = useState('small')
    const [level, setLevel] = useState('mentions')
    return (
      <>
        <Switch
          data-testid="notifications-switch"
          checked={isOn}
          onChange={event => {
            setOn(event.target.checked)
          }}
          slotProps={{ input: { 'aria-label': 'Notifications' } }}
        />
        <Checkbox
          data-testid="grayscale-checkbox"
          checked={isTicked}
          onChange={event => {
            setTicked(event.target.checked)
          }}
          slotProps={{ input: { 'aria-label': 'Grayscale' } }}
        />
        <Radio
          data-testid="size-large"
          checked={size === 'large'}
          onChange={() => {
            setSize('large')
          }}
          slotProps={{ input: { 'aria-label': 'Large' } }}
        />
        <div
          role="switch"
          tabIndex={0}
          aria-checked={isAria}
          aria-label="Compact"
          data-testid="compact-switch"
          onClick={() => {
            setAria(on => !on)
          }}
          onKeyDown={() => undefined}
        />
        <div role="menu">
          <div
            role="menuitemcheckbox"
            tabIndex={-1}
            aria-checked={isMuted}
            data-testid="room-mute"
            onClick={() => {
              setMuted(on => !on)
            }}
            onKeyDown={() => undefined}
          >
            Mute
          </div>
          <div
            role="menuitemradio"
            tabIndex={-1}
            aria-checked={level === 'all'}
            data-testid="room-notify-all"
            onClick={() => {
              setLevel('all')
            }}
            onKeyDown={() => undefined}
          >
            All messages
          </div>
        </div>
        <button type="button" data-testid="plain-button">
          Plain
        </button>
      </>
    )
  }

  it('a switch reports the state chosen, both ways', () => {
    const { named } = renderTracked(<Choices />)
    const toggle = screen.getByRole('switch', { name: 'Notifications' })

    fireEvent.click(toggle)
    fireEvent.click(toggle)

    expect(named('ui_clicked')).toEqual([
      expect.objectContaining({
        target: 'notifications-switch',
        checked: true
      }),
      expect.objectContaining({
        target: 'notifications-switch',
        checked: false
      })
    ])
  })

  it('a checkbox reports the state chosen, both ways', () => {
    const { named } = renderTracked(<Choices />)
    const box = screen.getByRole('checkbox', { name: 'Grayscale' })

    fireEvent.click(box)
    fireEvent.click(box)

    expect(named('ui_clicked')).toEqual([
      expect.objectContaining({ target: 'grayscale-checkbox', checked: false }),
      expect.objectContaining({ target: 'grayscale-checkbox', checked: true })
    ])
  })

  it('a radio reports that it is now chosen', () => {
    const { named } = renderTracked(<Choices />)

    fireEvent.click(screen.getByRole('radio', { name: 'Large' }))

    expect(named('ui_clicked')).toEqual([
      expect.objectContaining({ target: 'size-large', checked: true })
    ])
  })

  // An element with `aria-checked` still holds the old state when the click
  // is captured: the state reported is the one the click chooses
  it('a switch drawn without an input reports the new state, not the old one', () => {
    const { named } = renderTracked(<Choices />)
    const toggle = screen.getByRole('switch', { name: 'Compact' })

    fireEvent.click(toggle)
    fireEvent.click(toggle)

    expect(named('ui_clicked')).toEqual([
      expect.objectContaining({ target: 'compact-switch', checked: true }),
      expect.objectContaining({ target: 'compact-switch', checked: false })
    ])
  })

  it('a ticked item of a menu reports the new state', () => {
    const { named } = renderTracked(<Choices />)

    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Mute' }))

    expect(named('ui_clicked')).toEqual([
      expect.objectContaining({
        target: 'room-mute',
        role: 'menuitemcheckbox',
        checked: false
      })
    ])
  })

  it('a chosen item of a menu reports that it is now chosen', () => {
    const { named } = renderTracked(<Choices />)

    fireEvent.click(screen.getByRole('menuitemradio', { name: 'All messages' }))

    expect(named('ui_clicked')).toEqual([
      expect.objectContaining({
        target: 'room-notify-all',
        role: 'menuitemradio',
        checked: true
      })
    ])
  })

  it('a button reports no choice', () => {
    const { named } = renderTracked(<Choices />)

    fireEvent.click(screen.getByRole('switch', { name: 'Notifications' }))
    fireEvent.click(screen.getByRole('button', { name: 'Plain' }))

    const [toggle, button] = named('ui_clicked')
    expect(toggle).toEqual(expect.objectContaining({ checked: true }))
    expect(button).toEqual(
      expect.objectContaining({ target: 'plain-button', role: 'button' })
    )
    expect(button).not.toHaveProperty('checked')
  })
})

describe('a dialog, as a page viewed', () => {
  function WithDialog({ testId }: { testId?: string }): ReactElement {
    const [isOpen, setOpen] = useState(false)
    return (
      <>
        <Button
          data-testid="open-dialog"
          onClick={() => {
            setOpen(true)
          }}
        >
          Forward
        </Button>
        <Dialog
          open={isOpen}
          aria-labelledby="dialog-title"
          {...(testId && { 'data-testid': testId })}
          onClose={() => {
            setOpen(false)
          }}
        >
          <h2 id="dialog-title">Forward the message</h2>
          <Button
            data-testid="dialog-close"
            onClick={() => {
              setOpen(false)
            }}
          >
            Close
          </Button>
        </Dialog>
      </>
    )
  }

  async function openAt(ms: number, at: (ms: number) => void): Promise<void> {
    at(ms)
    fireEvent.click(screen.getByRole('button', { name: 'Forward' }))
    await screen.findByRole('dialog', { name: 'Forward the message' })
    await settle()
  }

  async function closeAt(ms: number, at: (ms: number) => void): Promise<void> {
    at(ms)
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    await settle()
  }

  it('reports its test id, the view under it and the time it was shown', async () => {
    const at = clockAt()
    const { named } = renderTracked(<WithDialog testId="forward-dialog" />)

    await openAt(1000, at)
    await closeAt(4000, at)

    expect(named('dialog_left')).toEqual([
      {
        name: 'dialog_left',
        dialog: 'forward-dialog',
        view: '/rooms/:roomId',
        durationMs: 3000
      }
    ])
  })

  it('is reported once, and not before it is closed', async () => {
    const at = clockAt()
    const { named } = renderTracked(<WithDialog testId="forward-dialog" />)

    await openAt(1000, at)
    expect(named('dialog_left')).toEqual([])
    await closeAt(2500, at)

    expect(named('dialog_left')).toHaveLength(1)
  })

  it('is unknown without a test id, never named after its text', async () => {
    const at = clockAt()
    const { named } = renderTracked(<WithDialog />)

    await openAt(1000, at)
    await closeAt(2000, at)

    expect(named('dialog_left')).toEqual([
      expect.objectContaining({ dialog: 'unknown', durationMs: 1000 })
    ])
    expect(JSON.stringify(named('dialog_left'))).not.toMatch(/Forward/)
  })

  it('is unknown when its test id looks like an id of a room', async () => {
    const at = clockAt()
    const { named } = renderTracked(<WithDialog testId="!room:hs" />)

    await openAt(1000, at)
    await closeAt(2000, at)

    expect(named('dialog_left')).toEqual([
      expect.objectContaining({ dialog: 'unknown' })
    ])
  })

  // As `page_left`: the time seen leaves when the page is hidden, and the
  // time hidden is never counted
  it('still open when the page is hidden, reports the time it was seen', async () => {
    const at = clockAt()
    const { named } = renderTracked(<WithDialog testId="forward-dialog" />)

    await openAt(1000, at)
    at(3000)
    setHidden(true)

    expect(named('dialog_left')).toEqual([
      expect.objectContaining({ dialog: 'forward-dialog', durationMs: 2000 })
    ])

    at(10_000)
    setHidden(false)
    await closeAt(11_000, at)

    expect(named('dialog_left')).toEqual([
      expect.objectContaining({ dialog: 'forward-dialog', durationMs: 2000 }),
      expect.objectContaining({ dialog: 'forward-dialog', durationMs: 1000 })
    ])
  })

  // Its time left at the hide: closing it unseen adds no second, empty one
  it('hidden, then closed while still hidden, is reported once', async () => {
    const at = clockAt()
    const { named } = renderTracked(<WithDialog testId="forward-dialog" />)

    await openAt(1000, at)
    at(3000)
    setHidden(true)
    await closeAt(8000, at)
    at(9000)
    setHidden(false)

    expect(named('dialog_left')).toEqual([
      {
        name: 'dialog_left',
        dialog: 'forward-dialog',
        view: '/rooms/:roomId',
        durationMs: 2000
      }
    ])
  })
})

/*
 * Only a dialog of MUI is a page viewed. A floating window (a thread, a
 * call) has `role=dialog` but stays beside the page, and a popover whose
 * paper is a dialog (who reacted) is a menu: neither sends `dialog_left`.
 * Each case moves the clock and hides the page, when a dialog open would
 * report, with a real dialog beside it that does.
 */
describe('what is not a dialog', () => {
  function Shown({
    isOnBody,
    children
  }: {
    isOnBody: boolean
    children: ReactNode
  }): ReactElement {
    const [isOpen, setOpen] = useState(false)
    const content = isOpen ? children : null
    return (
      <>
        <Button
          onClick={() => {
            setOpen(!isOpen)
          }}
        >
          Toggle
        </Button>
        {isOnBody ? createPortal(content, document.body) : content}
      </>
    )
  }

  function Control(): ReactElement {
    const [isOpen, setOpen] = useState(false)
    return (
      <>
        <Button
          onClick={() => {
            setOpen(true)
          }}
        >
          Open control
        </Button>
        <Dialog
          open={isOpen}
          aria-labelledby="control-title"
          data-testid="control-dialog"
          onClose={() => {
            setOpen(false)
          }}
        >
          <h2 id="control-title">Control</h2>
        </Dialog>
      </>
    )
  }

  const thread = (
    <FloatingWindowStack>
      <FloatingWindow
        label="Thread"
        header={<span>Thread</span>}
        isMinimized={false}
        data-testid="thread-window"
      >
        <p>replies</p>
      </FloatingWindow>
    </FloatingWindowStack>
  )
  const call = (
    <CallWindow
      title="General"
      menuLabel="Window"
      menuIcon={<span />}
      actions={[]}
      rect={{ x: 10, y: 10, width: 420, height: 340 }}
      onDrag={({ from }) => from}
      onDone={() => undefined}
      data-testid="call-window"
    >
      <p>call</p>
    </CallWindow>
  )

  it.each([
    ['a thread window, in the page', thread, false, 'Thread'],
    ['a thread window, on the body', thread, true, 'Thread'],
    ['a call window, in the page', call, false, 'General'],
    ['a call window, on the body', call, true, 'General']
  ])('%s sends no dialog_left', async (_name, floating, isOnBody, label) => {
    const at = clockAt()
    const { named } = renderTracked(
      <>
        <Shown isOnBody={isOnBody}>{floating}</Shown>
        <Control />
      </>
    )

    at(1000)
    fireEvent.click(screen.getByRole('button', { name: 'Toggle' }))
    await screen.findByRole('dialog', { name: label })
    fireEvent.click(screen.getByRole('button', { name: 'Open control' }))
    await screen.findByRole('dialog', { name: 'Control' })
    await settle()
    at(3000)
    setHidden(true)
    at(4000)
    setHidden(false)
    at(6000)
    fireEvent.click(
      screen.getByRole('button', { name: 'Toggle', hidden: true })
    )
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: label, hidden: true })
      ).toBeNull()
    })
    await settle()

    expect(named('dialog_left')).toEqual([
      expect.objectContaining({ dialog: 'control-dialog', durationMs: 2000 })
    ])
  })

  it('who reacted, a popover drawn as a dialog, sends no dialog_left', async () => {
    const at = clockAt()
    const { named } = renderTracked(
      <>
        <ReactionChips
          reactions={['❤️', '👍'].map(key => ({
            key,
            count: 2,
            isOwn: false,
            label: key,
            names: ['Alice', 'Bob']
          }))}
          onToggle={() => undefined}
          moreLabel="Who reacted"
        />
        <Control />
      </>
    )

    at(1000)
    fireEvent.click(screen.getByRole('button', { name: 'Who reacted' }))
    const popover = await screen.findByRole('dialog', { name: 'Who reacted' })
    await settle()
    at(3000)
    setHidden(true)
    at(4000)
    setHidden(false)
    at(6000)
    fireEvent.keyDown(popover, { key: 'Escape' })
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Who reacted' })).toBeNull()
    })
    await settle()
    // The control: a dialog opened now, closed 1 s later, is reported
    fireEvent.click(screen.getByRole('button', { name: 'Open control' }))
    const control = await screen.findByRole('dialog', { name: 'Control' })
    await settle()
    at(7000)
    fireEvent.keyDown(control, { key: 'Escape' })
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Control' })).toBeNull()
    })
    await settle()

    expect(named('dialog_left')).toEqual([
      expect.objectContaining({ dialog: 'control-dialog', durationMs: 1000 })
    ])
  })
})

// Inside Twake Space the dialogs render on its overlay, another document
// (D111): what happens there is captured as on the page of Chat
describe('on the overlay of Twake Space', () => {
  let frame: HTMLIFrameElement
  let overlay: Overlay
  let overlayBody: HTMLElement

  beforeEach(() => {
    frame = document.createElement('iframe')
    document.body.appendChild(frame)
    const body = frame.contentDocument?.body
    if (!body) throw new Error('jsdom gave the frame no document')
    overlayBody = body
    overlay = {
      getStatus: () => 'connected',
      getBody: () => overlayBody,
      subscribe: () => () => undefined
    }
  })

  afterEach(() => {
    // Unmounted while the frame is there: its portal is in that document
    cleanup()
    frame.remove()
  })

  function OverlayDialog(): ReactElement {
    const [isOpen, setOpen] = useState(false)
    return (
      <>
        <Button
          data-testid="open-dialog"
          onClick={() => {
            setOpen(true)
          }}
        >
          Report
        </Button>
        <Dialog
          open={isOpen}
          data-testid="report-dialog"
          aria-labelledby="overlay-title"
          onClose={() => {
            setOpen(false)
          }}
        >
          <h2 id="overlay-title">Report the room</h2>
          <Switch
            data-testid="report-block"
            slotProps={{ input: { 'aria-label': 'Block too' } }}
          />
          <Button
            data-testid="report-cancel"
            onClick={() => {
              setOpen(false)
            }}
          >
            Cancel
          </Button>
        </Dialog>
      </>
    )
  }

  const onOverlay = (): BoundFunctions<typeof queries> => within(overlayBody)

  async function open(): Promise<void> {
    fireEvent.click(screen.getByRole('button', { name: 'Report' }))
    await onOverlay().findByRole('dialog', { name: 'Report the room' })
    await settle()
  }

  it('renders the dialog on the overlay (what the specs below rely on)', async () => {
    renderTracked(<OverlayDialog />, overlay)

    await open()

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(onOverlay().getByRole('dialog')).toBeTruthy()
  })

  it('captures a click on a control of the overlay', async () => {
    const { named } = renderTracked(<OverlayDialog />, overlay)
    await open()

    fireEvent.click(onOverlay().getByRole('switch', { name: 'Block too' }))

    expect(named('ui_clicked')).toEqual([
      expect.objectContaining({ target: 'open-dialog' }),
      expect.objectContaining({
        target: 'report-block',
        checked: true,
        view: '/rooms/:roomId'
      })
    ])
  })

  it('reports a dialog of the overlay once closed', async () => {
    const at = clockAt()
    const { named } = renderTracked(<OverlayDialog />, overlay)

    at(1000)
    await open()
    at(1500)
    fireEvent.click(onOverlay().getByRole('button', { name: 'Cancel' }))
    await waitFor(() => {
      expect(onOverlay().queryByRole('dialog')).toBeNull()
    })
    await settle()

    expect(named('dialog_left')).toEqual([
      {
        name: 'dialog_left',
        dialog: 'report-dialog',
        view: '/rooms/:roomId',
        durationMs: 500
      }
    ])
  })

  // As in the app: Twake Space answers after Chat has started, the overlay
  // connects then
  it('captures a click on the overlay once it connects after the start', async () => {
    let status: 'connecting' | 'connected' = 'connecting'
    const listeners = new Set<() => void>()
    const late: Overlay = {
      getStatus: () => status,
      getBody: () => (status === 'connected' ? overlayBody : null),
      subscribe: listener => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      }
    }
    const { named } = renderTracked(<OverlayDialog />, late)

    act(() => {
      status = 'connected'
      listeners.forEach(listener => {
        listener()
      })
    })
    await open()
    fireEvent.click(onOverlay().getByRole('switch', { name: 'Block too' }))

    expect(named('ui_clicked')).toContainEqual(
      expect.objectContaining({ target: 'report-block', checked: true })
    )
  })
})

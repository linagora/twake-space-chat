/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { type ReactElement } from 'react'

import { type Sdk } from '@linagora/twake-sdk'

import { getFeedbackService } from '@/app/errorReporting'
import { renderWithTheme } from '@/test/renderWithTheme'
import { spaceBelow } from '@/test/spaceBelow'

import { FramedShell } from './AppFrame'
import { staticIdOr } from './analyticsCapture'
import { chatKeys } from './queries'

// react-router 8 is ES modules only, which Jest cannot run as CommonJS
let mockPath = '/'
const mockNavigate = jest.fn()
const mockSetSearchParams = jest.fn()
jest.mock('react-router', () => ({
  useNavigate: () => mockNavigate,
  useSearchParams: () => [new URLSearchParams(), mockSetSearchParams],
  useMatch: (pattern: string) => {
    const source = pattern
      .replace(/\/\*$/, '(?:/.*)?')
      .replace(/:(\w+)/g, '(?<$1>[^/]+)')
    const found = new RegExp(`^${source}$`).exec(mockPath)
    return found ? { params: found.groups ?? {} } : null
  }
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, values?: { name?: string }) =>
      values?.name ? `${key} ${values.name}` : key,
    lang: 'en'
  })
}))

const mockSignOut = jest.fn(() => Promise.resolve())
jest.mock('@/app/session', () => ({
  useSession: () => ({ signOut: mockSignOut })
}))
jest.mock('@linagora/twake-bar', () => ({
  SdkProvider: ({ children }: { children: ReactElement }) => children,
  TwakeBar: ({
    onLogOut,
    slots
  }: {
    onLogOut: () => void
    slots?: { right?: ReactElement }
  }) => (
    <div role="banner">
      <button data-testid="twake-bar" onClick={onLogOut} />
      {slots?.right}
    </div>
  )
}))
jest.mock('@/app/errorReporting', () => ({ getFeedbackService: jest.fn() }))
jest.mock('@linagora/twake-feedback', () => ({
  getFeedbackLabels: () => ({}),
  FeedbackBarButton: () => <button>Something wrong?</button>
}))

interface MockApp {
  tracking: { trackUiAction: jest.Mock }
  rooms: { fetchRoomList: () => Promise<unknown[]> }
  profile: {
    setStatus: (() => void) | null
    trackProfileOpened: jest.Mock
    fetchOwnProfile: () => Promise<null>
  }
  settings: { openSupport: jest.Mock | null }
  calls: {
    callControls: {
      subscribe: () => () => void
      currentRoomId: () => string | null
    } | null
  }
}
let mockApp: MockApp
let mockPlatform: Sdk | null = null
// The chunks of the call window, fetched by the real lazy panels
jest.mock('./calls/FloatingCall', () => ({
  FloatingCall: () => <i data-testid="floating-call" />
}))
jest.mock('./calls/PipCall', () => ({
  PipCall: () => <i data-testid="pip-call" />
}))
jest.mock('./calls/useNotePlacement', () => ({ useNotePlacement: () => null }))
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({
    app: mockApp,
    accountKey: 'account',
    userId: '@me:t',
    platform: mockPlatform
  })
}))
let mockPerson: { displayName: string; avatarUrl: string | null } | null = null
jest.mock('./usePerson', () => ({ usePerson: () => mockPerson }))
let mockOtherAccounts: [
  string,
  { unreadCount: number; mentionCount: number }
][] = []
jest.mock('./accounts', () => ({
  ...jest.requireActual<object>('./accounts'),
  useAccountsUnread: () => new Map(mockOtherAccounts)
}))
jest.mock('./AccountsSettings', () => ({
  AccountMenuItems: ({ onAdd }: { onAdd: () => void }) => (
    <button data-testid="add-account" onClick={onAdd} />
  ),
  SignOutAllItem: () => null
}))
jest.mock('./AddAccountDialog', () => ({
  AddAccountDialog: ({ onClose }: { onClose: () => void }) => (
    <button data-testid="add-account-dialog" onClick={onClose} />
  )
}))
jest.mock('./StatusDialog', () => ({
  StatusDialog: ({ onClose }: { onClose: () => void }) => (
    <button data-testid="status-dialog" onClick={onClose} />
  )
}))
jest.mock('./ShortcutsDialog', () => ({
  ShortcutsDialog: ({ onClose }: { onClose: () => void }) => (
    <button data-testid="shortcuts-dialog" onClick={onClose} />
  )
}))
jest.mock('./QuickSwitcher', () => ({
  QuickSwitcher: () => <div data-testid="quick-switcher" />
}))
jest.mock('./PersonalizeDialog', () => ({ PersonalizeDialog: () => null }))
jest.mock('./OfflineBanner', () => ({ OfflineBanner: () => null }))
jest.mock('./PersonAvatar', () => ({
  PersonAvatar: ({ mxcUrl }: { mxcUrl: string | null }) => (
    <i data-testid="avatar">{mxcUrl}</i>
  )
}))
jest.mock('@/ds/VideoPreview/MiniPlayer', () => ({ MiniPlayer: () => null }))
// The filled icons of the current tab, told apart from the outlined ones
jest.mock('@/ds/icons', () => ({
  ...jest.requireActual<object>('@/ds/icons'),
  BellFilled: () => <svg data-testid="filled-icon" data-of="activity" />,
  DiscussFilled: () => <svg data-testid="filled-icon" data-of="chat" />,
  PeoplesFilled: () => <svg data-testid="filled-icon" data-of="contacts" />,
  SettingFilled: () => <svg data-testid="filled-icon" data-of="settings" />
}))

const ME = { name: 'Me', avatarUrl: 'mxc://me' }

function renderAt(
  path: string,
  waiting: { unread: number; mentions?: number }[] = [],
  profile: typeof ME | null = ME
): void {
  mockPath = path
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } }
  })
  client.setQueryData(
    chatKeys.rooms('account'),
    waiting.map(({ unread, mentions = 0 }) => ({
      unread: { unreadCount: unread, mentionCount: mentions }
    }))
  )
  client.setQueryData(chatKeys.ownProfile('account'), profile)
  renderWithTheme(
    <QueryClientProvider client={client}>
      <FramedShell
        labels={{ start: 's', main: 'm', end: 'e' }}
        start={<i />}
        main={<i />}
      />
    </QueryClientProvider>
  )
}

function setNarrow(isNarrow: boolean): void {
  window.matchMedia = jest.fn().mockReturnValue({
    matches: isNarrow,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined
  })
}

beforeEach(() => {
  jest.clearAllMocks()
  mockPlatform = null
  mockOtherAccounts = []
  mockPerson = null
  setNarrow(false)
  mockApp = {
    tracking: { trackUiAction: jest.fn() },
    rooms: { fetchRoomList: () => Promise.resolve([]) },
    profile: {
      setStatus: () => undefined,
      trackProfileOpened: jest.fn(),
      fetchOwnProfile: () => Promise.resolve(null)
    },
    settings: { openSupport: null },
    calls: { callControls: null }
  }
})

function startCall(): void {
  mockApp.calls.callControls = {
    subscribe: () => () => undefined,
    currentRoomId: () => '!call:t'
  }
}

const pick = (testId: string): void => {
  fireEvent.click(screen.getByTestId(testId))
}

describe('FramedShell', () => {
  it('holds the quick switcher on every screen', () => {
    renderAt('/contacts')

    expect(screen.getByTestId('quick-switcher')).not.toBe(null)
  })

  it('lets the call pop out of the tab from every screen of the frame', async () => {
    startCall()
    renderAt('/contacts')

    expect(await screen.findByTestId('pip-call')).not.toBe(null)
  })

  it('keeps the window of the call over every screen of the frame', async () => {
    startCall()
    renderAt('/contacts')

    expect(await screen.findByTestId('floating-call')).not.toBe(null)
  })

  it('shows nothing of the call without one', async () => {
    renderAt('/contacts')

    await act(() => Promise.resolve())
    expect(screen.queryByTestId('pip-call')).toBe(null)
    expect(screen.queryByTestId('floating-call')).toBe(null)
  })

  it('shows the bar of the platform when there is one, which signs out', () => {
    mockPlatform = {} as Sdk
    renderAt('/')

    expect(screen.queryByTestId('app-bar-help')).toBe(null)
    pick('twake-bar')
    expect(mockSignOut).toHaveBeenCalled()
  })
})

describe('the feedback button', () => {
  const feedbackOn = (): void => {
    jest.mocked(getFeedbackService).mockReturnValue({
      attach: jest.fn(() => jest.fn()),
      setColorScheme: jest.fn()
    })
  }
  const feedbackIn = (banner: HTMLElement): HTMLElement =>
    within(banner).getByRole('button', { name: 'Something wrong?' })

  it('is in the local app bar, before help', () => {
    feedbackOn()
    renderAt('/')

    const feedback = feedbackIn(screen.getByRole('banner'))
    expect(
      feedback.compareDocumentPosition(screen.getByTestId('app-bar-help')) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  it('is in the bar of the platform when there is one, and only there', () => {
    feedbackOn()
    mockPlatform = {} as Sdk
    renderAt('/')

    feedbackIn(screen.getByRole('banner'))
    expect(
      screen.getAllByRole('button', { name: 'Something wrong?' })
    ).toHaveLength(1)
  })

  it.each([
    ['the local bar', null],
    ['the bar of the platform', {} as Sdk]
  ])('is not in %s when the feedback is off', (_name, platform) => {
    jest.mocked(getFeedbackService).mockReturnValue(null)
    mockPlatform = platform
    renderAt('/')

    expect(screen.queryByRole('button', { name: 'Something wrong?' })).toBe(
      null
    )
  })
})

describe('the bottom bar', () => {
  it('keeps the open room in the centre on a wide screen', () => {
    renderAt('/rooms/!r')

    pick('nav-contacts')
    expect(mockNavigate).toHaveBeenLastCalledWith('/rooms/!r/contacts')
    pick('nav-activity')
    expect(mockNavigate).toHaveBeenLastCalledWith('/rooms/!r/activity')
    pick('nav-chat')
    expect(mockNavigate).toHaveBeenLastCalledWith('/rooms/!r')
  })

  it('leaves the room on a phone, where one pane shows at a time', () => {
    setNarrow(true)
    renderAt('/rooms/!r')

    pick('nav-contacts')
    expect(mockNavigate).toHaveBeenLastCalledWith('/contacts')
    pick('nav-activity')
    expect(mockNavigate).toHaveBeenLastCalledWith('/activity')
    pick('nav-chat')
    expect(mockNavigate).toHaveBeenLastCalledWith('/')
  })

  it('opens the settings', () => {
    renderAt('/rooms/!r')

    pick('open-settings')

    expect(mockNavigate).toHaveBeenLastCalledWith('/settings')
    expect(mockApp.tracking.trackUiAction).toHaveBeenCalledWith({
      name: 'settings_opened',
      what: 'screen',
      input: 'pointer'
    })
  })

  it.each([
    ['/rooms/!r', 'nav-chat'],
    ['/activity', 'nav-activity'],
    ['/rooms/!r/activity', 'nav-activity'],
    ['/contacts', 'nav-contacts'],
    ['/rooms/!r/contacts', 'nav-contacts'],
    ['/settings', 'open-settings'],
    ['/settings/about', 'open-settings']
  ])('marks the tab of %s', (path, selected) => {
    renderAt(path)

    for (const tab of [
      'nav-chat',
      'nav-activity',
      'nav-contacts',
      'open-settings'
    ]) {
      expect(screen.getByTestId(tab).getAttribute('aria-current')).toBe(
        tab === selected ? 'page' : null
      )
    }
  })

  // Clément, 2026-11-09: the current tab shows its filled icon
  it.each([
    ['/rooms/!r', 'nav-chat', 'chat'],
    ['/activity', 'nav-activity', 'activity'],
    ['/contacts', 'nav-contacts', 'contacts'],
    ['/settings', 'open-settings', 'settings']
  ])('on %s, only the current tab shows its filled icon', (path, tab, of) => {
    renderAt(path)

    const filled = screen.getAllByTestId('filled-icon')
    expect(filled.map(icon => icon.dataset.of)).toEqual([of])
    expect(screen.getByTestId(tab).contains(filled[0] ?? null)).toBe(true)
  })

  // Clément, 2026-11-13: the Chat badge counts the account on screen alone;
  // what waits elsewhere shows on the avatar button of the app bar
  it('counts the account on screen alone, whatever waits in another', () => {
    mockOtherAccounts = [
      ['@me:t', { unreadCount: 100, mentionCount: 0 }],
      ['@other:t', { unreadCount: 2, mentionCount: 0 }]
    ]
    renderAt('/', [{ unread: 1 }, { unread: 2 }])

    const badge = screen.getByTestId('nav-chat').querySelector('[aria-label]')
    expect(badge?.textContent).toBe('3')
    expect(badge?.getAttribute('aria-label')).toBe('rooms.unread')
  })

  it('shows no badge on Chat when only another account has unread messages', () => {
    mockOtherAccounts = [
      ['@me:t', { unreadCount: 0, mentionCount: 0 }],
      ['@other:t', { unreadCount: 2, mentionCount: 0 }]
    ]
    renderAt('/', [{ unread: 0 }])

    expect(screen.getByTestId('nav-chat').querySelector('[aria-label]')).toBe(
      null
    )
    expect(screen.getByTestId('nav-chat').textContent).not.toMatch(/\d/)
  })

  it('shows no badge on Chat when nothing is unread anywhere', () => {
    mockOtherAccounts = [
      ['@me:t', { unreadCount: 0, mentionCount: 0 }],
      ['@other:t', { unreadCount: 0, mentionCount: 0 }]
    ]
    renderAt('/', [{ unread: 0 }])

    expect(screen.getByTestId('nav-chat').querySelector('[aria-label]')).toBe(
      null
    )
  })

  it('counts the mentions of every account on the bell of Activity', () => {
    mockOtherAccounts = [
      ['@me:t', { unreadCount: 0, mentionCount: 100 }],
      ['@other:t', { unreadCount: 0, mentionCount: 2 }]
    ]
    renderAt('/', [{ unread: 0, mentions: 3 }])

    expect(screen.getByTestId('nav-activity').textContent).toMatch(
      /(^|\D)5(\D|$)/
    )
  })
})

describe('the account button of the app bar', () => {
  const PLAIN = 'frame.account'

  it('shows an indicator and says so while another account has unread messages', () => {
    mockOtherAccounts = [
      ['@me:t', { unreadCount: 0, mentionCount: 0 }],
      ['@other:t', { unreadCount: 1, mentionCount: 0 }]
    ]
    renderAt('/', [{ unread: 0 }])

    const button = screen.getByTestId('app-bar-account')
    expect(button.querySelector('[data-testid="account-unread"]')).not.toBe(
      null
    )
    const name = button.getAttribute('aria-label') ?? ''
    expect(name).toMatch(/account/i)
    expect(name).not.toBe(PLAIN)
  })

  it('shows none when no other account has unread messages', () => {
    mockOtherAccounts = [
      ['@me:t', { unreadCount: 7, mentionCount: 0 }],
      ['@other:t', { unreadCount: 0, mentionCount: 0 }]
    ]
    renderAt('/', [{ unread: 3 }])

    const button = screen.getByTestId('app-bar-account')
    expect(button.querySelector('[data-testid="account-unread"]')).toBe(null)
    expect(button.getAttribute('aria-label')).toBe(PLAIN)
  })

  it('shows none with one account only', () => {
    mockOtherAccounts = [['@me:t', { unreadCount: 4, mentionCount: 0 }]]
    renderAt('/', [{ unread: 4 }])

    const button = screen.getByTestId('app-bar-account')
    expect(button.querySelector('[data-testid="account-unread"]')).toBe(null)
    expect(button.getAttribute('aria-label')).toBe(PLAIN)
  })
})

describe('the Twake apps button of the local bar (#991)', () => {
  it('stays disabled without a platform, and its tooltip says why', async () => {
    renderAt('/')

    const button = screen.getByTestId('app-bar-apps')
    expect(button.hasAttribute('disabled')).toBe(true)
    // A disabled button gets no pointer event: the box around it does
    const box = button.parentElement
    if (!box) throw new Error('the button has no box around it')
    fireEvent.mouseOver(box)
    // jsdom has no layout: IconAction hides a tip whose button looks clipped
    expect(
      (await screen.findByRole('tooltip', { hidden: true })).textContent
    ).toBe('frame.appsUnavailable')
  })
})

describe('the menus and dialogs of the frame', () => {
  it('are all closed at first', () => {
    renderAt('/')

    for (const testId of [
      'help-about',
      'about-version',
      'shortcuts-dialog',
      'account-identity',
      'status-dialog',
      'add-account-dialog'
    ]) {
      expect(screen.queryByTestId(testId)).toBe(null)
    }
    expect(
      screen.getByTestId('app-bar-account').getAttribute('aria-expanded')
    ).not.toBe('true')
  })

  // Issue #1446: an address with a broken escape names no room, and the
  // frame around it still works
  it('open the account menu at /rooms/%E0, an address with a broken escape', () => {
    expect(() => {
      renderAt('/rooms/%E0')
    }).not.toThrow()

    pick('app-bar-account')

    expect(
      screen.getByTestId('app-bar-account').getAttribute('aria-expanded')
    ).toBe('true')
  })

  it('say that the account menu is open', () => {
    renderAt('/')

    pick('app-bar-account')

    expect(
      screen.getByTestId('app-bar-account').getAttribute('aria-expanded')
    ).toBe('true')
  })

  it.each([
    ['app-bar-help', 'help-shortcuts', 'shortcuts-dialog'],
    ['app-bar-account', 'set-my-status', 'status-dialog'],
    ['app-bar-account', 'add-account', 'add-account-dialog']
  ])('%s › %s opens a dialog that closes', async (menu, item, dialog) => {
    renderAt('/')

    pick(menu)
    pick(item)
    fireEvent.click(await screen.findByTestId(dialog))

    expect(screen.queryByTestId(dialog)).toBe(null)
  })
})

describe('the keys of the shell', () => {
  it('leaves F6 to an open menu of the bar', () => {
    renderAt('/')
    pick('app-bar-help')
    const item = screen.getByTestId('help-about')

    const isDefaultKept = fireEvent.keyDown(item, { key: 'F6' })

    expect(isDefaultKept).toBe(true)
  })
})

describe('the help menu', () => {
  it('opens the shortcuts', () => {
    renderAt('/')

    pick('app-bar-help')
    pick('help-shortcuts')

    expect(screen.getByTestId('shortcuts-dialog')).not.toBe(null)
    expect(mockApp.tracking.trackUiAction).toHaveBeenCalledWith({
      name: 'shortcuts_opened',
      source: 'help_menu',
      input: 'pointer'
    })
  })

  it('shows the version, until the dialog is closed', async () => {
    renderAt('/')

    pick('app-bar-help')
    pick('help-about')
    expect(screen.getByTestId('about-version').textContent).toBe(
      'rooms.version'
    )

    fireEvent.click(screen.getByRole('button', { name: /close/i }))
    await waitFor(() => {
      expect(screen.queryByTestId('about-version')).toBe(null)
    })
  })

  // Need of Clément, 2026-12-02: no footer, so the version sat on the edge
  it('leaves room under the version, down to the edge of the About dialog', () => {
    renderAt('/')

    pick('app-bar-help')
    pick('help-about')
    const version = screen.getByTestId('about-version')
    const paper = version.closest<HTMLElement>('.MuiDialog-paper')
    if (!paper) throw new Error('no paper')
    expect(spaceBelow(version, paper)).toBeGreaterThanOrEqual(24)
  })

  // Need of 2026-11-09 (every page viewed is tracked): `dialog_left` names a
  // dialog after the test id of its root on the body
  it('names the About dialog on its root, for the time it was seen', () => {
    renderAt('/')

    pick('app-bar-help')
    pick('help-about')

    const root = document.body.querySelector(':scope > .MuiDialog-root')
    expect(root).not.toBeNull()
    expect(staticIdOr(root?.getAttribute('data-testid'))).not.toBe('unknown')
  })

  it('disables the support without a contact in the well-known', () => {
    renderAt('/')

    pick('app-bar-help')

    expect(
      screen.getByTestId('help-contact-support').getAttribute('aria-disabled')
    ).toBe('true')
  })

  it('opens the room of the support', async () => {
    mockApp.settings.openSupport = jest.fn(() =>
      Promise.resolve({ ok: true, roomId: '!s:t' })
    )
    renderAt('/')

    pick('app-bar-help')
    pick('help-contact-support')

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/rooms/!s%3At')
    })
  })

  it('says when the support could not be reached, until opened again', async () => {
    mockApp.settings.openSupport = jest.fn(() =>
      Promise.resolve({ ok: false, error: 'no_support' })
    )
    renderAt('/')

    pick('app-bar-help')
    pick('help-contact-support')

    await screen.findByRole('alert')
    expect(mockNavigate).not.toHaveBeenCalled()

    fireEvent.keyDown(screen.getByTestId('help-about'), { key: 'Escape' })
    pick('app-bar-help')
    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBe(null)
    })
  })
})

describe('the account menu', () => {
  it('names the user and tells that it was opened', () => {
    renderAt('/')

    pick('app-bar-account')

    expect(screen.getByTestId('account-identity').textContent).toBe(
      'rooms.account Me'
    )
    expect(screen.getByTestId('avatar').textContent).toBe('mxc://me')
    expect(mockApp.tracking.trackUiAction).toHaveBeenCalledWith({
      name: 'app_frame_used',
      target: 'account',
      input: 'pointer'
    })
  })

  it('falls back on the directory, then on the id, for the name', () => {
    mockPerson = { displayName: 'From ToM', avatarUrl: 'mxc://tom' }
    renderAt('/', [], null)
    pick('app-bar-account')
    expect(screen.getByTestId('account-identity').textContent).toBe(
      'rooms.account From ToM'
    )
    expect(screen.getByTestId('avatar').textContent).toBe('mxc://tom')
  })

  it('names the user by the id when nothing else is known', () => {
    renderAt('/', [], null)
    pick('app-bar-account')
    expect(screen.getByTestId('account-identity').textContent).toBe(
      'rooms.account @me:t'
    )
  })

  it('opens the profile in the side pane of the room', () => {
    renderAt('/rooms/!a%3Ab')

    pick('app-bar-account')
    pick('open-my-profile')

    expect(mockApp.profile.trackProfileOpened).toHaveBeenCalledWith(
      '!a:b',
      'account_menu',
      'pointer'
    )
    expect(mockSetSearchParams).toHaveBeenCalledWith({ user: '@me:t' })
  })

  it('has no profile to open outside a room', () => {
    renderAt('/contacts')

    pick('app-bar-account')

    expect(
      screen.getByTestId('open-my-profile').getAttribute('aria-disabled')
    ).toBe('true')
  })

  it('sets a status only where the server takes one', () => {
    renderAt('/')
    pick('app-bar-account')
    pick('set-my-status')
    expect(screen.getByTestId('status-dialog')).not.toBe(null)
  })

  it('offers no status where the server takes none', () => {
    mockApp.profile.setStatus = null
    renderAt('/')

    pick('app-bar-account')

    expect(screen.queryByTestId('set-my-status')).toBe(null)
  })

  it('adds an account', () => {
    renderAt('/')

    pick('app-bar-account')
    pick('add-account')

    expect(screen.getByTestId('add-account-dialog')).not.toBe(null)
  })

  it('signs out', async () => {
    renderAt('/')

    pick('app-bar-account')
    pick('account-sign-out')

    await act(() => Promise.resolve())
    expect(mockSignOut).toHaveBeenCalled()
  })
})

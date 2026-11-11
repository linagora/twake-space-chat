/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen } from '@testing-library/react'
import type { ReactElement } from 'react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { controlsWithoutOwnId } from '@/test/controlIds'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import { renderWithTheme } from '@/test/renderWithTheme'

import { SettingsScreen } from './SettingsScreen'
import { ChatAppProvider } from './chatAppContext'
import type * as DevFlags from './devFlags'
import { useDevFlag } from './devFlags'

/*
 * Need of 2026-11-11 (Clément): a « Development » section of the Settings,
 * hidden by default, shown after 10 clicks on the version line « Version x.y.z » of the About page (not 9; the entry « About » of the list no longer counts: on a phone it hides the list). Its switch
 * turns on the flag « Meet call in an iframe » (`useDevFlag('meetIframe')`).
 * Per device: `twake-chat.dev.revealed` and `twake-chat.dev.meetIframe`
 * ('true') in localStorage. Ids: `open-development`, `settings-development`,
 * `toggle-dev-meet-iframe`. Words: `settings.development`,
 * `settings.devMeetIframe` (the t() mock answers the key).
 */

let mockSection: string | undefined
const mockNavigate = jest.fn()
jest.mock('react-router', () => ({
  useNavigate: () => mockNavigate,
  useParams: () => ({ section: mockSection }),
  useLocation: () => ({ pathname: '/settings', search: '', key: 'k' }),
  Navigate: () => null
}))
jest.mock('@/app/session', () => ({
  useSession: () => ({
    signOut: () => Promise.resolve(),
    signOutAll: () => Promise.resolve(),
    switchAccount: () => undefined,
    state: { status: 'ready', accounts: [], activeUserId: '@a:localhost' }
  })
}))
jest.mock('./AppFrame', () => ({
  FramedShell: ({ start, main }: { start: unknown; main: unknown }) => (
    <>
      {start}
      {main}
    </>
  ),
  useOwnProfile: () => ({ name: 'Ada', mxcUrl: undefined })
}))
// devFlags keeps a session fallback (blocked storage) in its module: a fresh
// copy per test keeps it from leaking between tests. React stays the same
// instance; the screen and the probe both reach the copy through this proxy.
let mockFlags: typeof DevFlags
jest.mock('./devFlags', () => ({
  useDevFlag: (...args: Parameters<typeof DevFlags.useDevFlag>) =>
    mockFlags.useDevFlag(...args),
  useDevReveal: () => mockFlags.useDevReveal()
}))
const react: unknown = jest.requireActual('react')
beforeEach(() => {
  jest.isolateModules(() => {
    jest.doMock('react', () => react)
    mockFlags = jest.requireActual('./devFlags')
  })
})
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const ME = '@a:localhost'
let analytics: InMemoryAnalytics

function Elsewhere(): ReactElement {
  const [on] = useDevFlag('meetIframe')
  return <p data-testid="elsewhere">{on ? 'on' : 'off'}</p>
}

async function renderSettings(section?: string): Promise<void> {
  stubMediaBrowser()
  mockSection = section
  analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(ME),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics
  })
  renderWithTheme(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
        <SettingsScreen />
        <Elsewhere />
      </ChatAppProvider>
    </QueryClientProvider>
  )
  for (let tick = 0; tick < 3; tick += 1) {
    await act(() => new Promise(resolve => setTimeout(resolve, 0)))
  }
}

const version = (): HTMLElement => screen.getByTestId('app-version')
const clickVersion = (times: number): void => {
  for (let i = 0; i < times; i += 1) fireEvent.click(version())
}
const clickAboutEntry = (times: number): void => {
  for (let i = 0; i < times; i += 1)
    fireEvent.click(screen.getByTestId('open-about'))
}
const developmentEntry = (): HTMLElement | null =>
  screen.queryByTestId('open-development')

describe('the Development section of the Settings', () => {
  beforeEach(() => {
    localStorage.clear()
    mockNavigate.mockClear()
    jest.useFakeTimers({ doNotFake: ['setTimeout', 'clearTimeout'] })
  })
  afterEach(() => {
    jest.useRealTimers()
    jest.restoreAllMocks()
  })

  it('is not in the list by default', async () => {
    await renderSettings()

    expect(developmentEntry()).toBeNull()
  })

  it('stays hidden after 9 clicks on the version line', async () => {
    await renderSettings('about')
    clickVersion(9)

    expect(developmentEntry()).toBeNull()
  })

  it('shows up after 10 clicks on the version line', async () => {
    await renderSettings('about')
    clickVersion(10)

    expect(
      screen.getByRole('button', { name: 'settings.development' })
    ).toBeTruthy()
  })

  it('still opens the About page on each click of its entry', async () => {
    await renderSettings()
    clickAboutEntry(3)

    expect(mockNavigate).toHaveBeenCalledTimes(3)
    expect(mockNavigate).toHaveBeenLastCalledWith('/settings/about')
  })

  it('does not reveal anything after 10 clicks on the « About » entry of the list', async () => {
    await renderSettings()
    clickAboutEntry(10)

    expect(developmentEntry()).toBeNull()
  })

  it('leaves the version line plain text: no button, not focusable', async () => {
    await renderSettings('about')

    expect(screen.queryByRole('button', { name: /rooms\.version/ })).toBeNull()
    expect(version().getAttribute('tabindex')).toBeNull()
    expect(version().getAttribute('role')).toBeNull()
  })

  it('starts counting again when 3 seconds pass between two clicks', async () => {
    await renderSettings('about')
    jest.useFakeTimers({ now: Date.now() })
    clickVersion(5)
    jest.advanceTimersByTime(3500)
    clickVersion(5)

    expect(developmentEntry()).toBeNull()

    clickVersion(5)
    expect(developmentEntry()).not.toBeNull()
  })

  it('counts clicks less than 3 seconds apart', async () => {
    await renderSettings('about')
    jest.useFakeTimers({ now: Date.now() })
    for (let i = 0; i < 10; i += 1) {
      fireEvent.click(version())
      jest.advanceTimersByTime(2000)
    }

    expect(developmentEntry()).not.toBeNull()
  })

  it('starts counting again when another section is chosen', async () => {
    await renderSettings('about')
    clickVersion(9)
    fireEvent.click(screen.getByTestId('open-appearance'))
    clickVersion(1)

    expect(developmentEntry()).toBeNull()
  })

  it('stays visible after a reload (kept on this device)', async () => {
    await renderSettings('about')
    clickVersion(10)
    expect(developmentEntry()).not.toBeNull()
    expect(localStorage.getItem('twake-chat.dev.revealed')).toBe('true')
  })

  it('is visible at start when this device revealed it', async () => {
    localStorage.setItem('twake-chat.dev.revealed', 'true')
    await renderSettings()

    expect(developmentEntry()).not.toBeNull()
  })

  it('does not crash when the storage is unavailable', async () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied')
    })
    await renderSettings('about')

    expect(() => {
      clickVersion(10)
    }).not.toThrow()
    expect(screen.getByTestId('app-version')).toBeTruthy()
    // Without storage the section still shows for the session
    expect(developmentEntry()).not.toBeNull()
  })

  it('does not open its page while it is hidden', async () => {
    await renderSettings('development')

    expect(screen.queryByTestId('settings-development')).toBeNull()
  })

  describe('once revealed', () => {
    beforeEach(() => {
      localStorage.setItem('twake-chat.dev.revealed', 'true')
    })

    it('offers the switch « Meet call in an iframe », off by default', async () => {
      await renderSettings('development')

      expect(screen.getByTestId('settings-development')).toBeTruthy()
      const toggle = screen.getByTestId<HTMLInputElement>(
        'toggle-dev-meet-iframe'
      )
      expect(toggle.checked).toBe(false)
      expect(screen.getByText('settings.devMeetIframe')).toBeTruthy()
      expect(controlsWithoutOwnId(document.body)).toEqual([])
    })

    it('turns the flag on and off, and the other components follow', async () => {
      await renderSettings('development')
      expect(screen.getByTestId('elsewhere').textContent).toBe('off')

      fireEvent.click(screen.getByTestId('toggle-dev-meet-iframe'))
      expect(screen.getByTestId('elsewhere').textContent).toBe('on')
      expect(localStorage.getItem('twake-chat.dev.meetIframe')).toBe('true')

      fireEvent.click(screen.getByTestId('toggle-dev-meet-iframe'))
      expect(screen.getByTestId('elsewhere').textContent).toBe('off')
    })

    it('shows the switch on when this device turned it on', async () => {
      localStorage.setItem('twake-chat.dev.meetIframe', 'true')
      await renderSettings('development')

      expect(
        screen.getByTestId<HTMLInputElement>('toggle-dev-meet-iframe').checked
      ).toBe(true)
    })

    it('tracks the opening of the section', async () => {
      await renderSettings()
      fireEvent.click(screen.getByTestId('open-development'))

      expect(analytics.events).toContainEqual({
        name: 'settings_opened',
        what: 'development',
        input: 'pointer'
      })
    })

    it('tracks each change of the flag', async () => {
      await renderSettings('development')
      fireEvent.click(screen.getByTestId('toggle-dev-meet-iframe'))
      fireEvent.click(screen.getByTestId('toggle-dev-meet-iframe'))

      const changes = analytics.events.filter(
        event => event.name === ('dev_flag_changed' as string)
      )
      expect(changes).toEqual([
        {
          name: 'dev_flag_changed',
          flag: 'meet_iframe',
          value: true,
          input: 'pointer'
        },
        {
          name: 'dev_flag_changed',
          flag: 'meet_iframe',
          value: false,
          input: 'pointer'
        }
      ])
    })
  })
})

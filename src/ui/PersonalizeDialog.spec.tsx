/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor
} from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { PersonalizeDialog } from './PersonalizeDialog'
import { ChatAppProvider } from './chatAppContext'
import {
  readDisplayPreferences,
  saveDisplayPreferences
} from './displayPreferences'

/*
 * The first-run dialog, versioned (need of Clément, 2026-11-14). Each step
 * has a stable id; the steps already seen are kept in the browser and in the
 * account data `app.twake.chat.personalized`. A release that adds steps (the
 * read receipts, the message field, the messages) shows the dialog again to
 * whoever did the first run, with the new steps ALONE, once; a brand-new
 * user sees every step; whoever saw all sees nothing. Each choice is saved
 * at once; closing marks the steps shown as seen; blocked storage: never
 * shown, as before (D261).
 */

const navigate = jest.fn()
jest.mock('react-router', () => ({
  useNavigate: () => navigate,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useLocation: () => ({ pathname: '/', search: '' })
}))

const ACCOUNT = '@me:twake.app'
const KEY = 'twake-chat.personalized'
/** The three steps of the first release, kept under their ids (D261). */
const FIRST_RUN = ['density', 'order', 'theme']
/** The ids of the six steps, in the order the dialog asks them. */
const ALL_STEPS = [...FIRST_RUN, 'seen-style', 'composer', 'align']

beforeAll(() => {
  // jsdom has no media queries: none matches
  Object.assign(window, {
    matchMedia: (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined
    })
  })
})

beforeEach(() => {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: 1300
  })
  Object.defineProperty(window.screen, 'width', {
    configurable: true,
    value: 1920
  })
  localStorage.clear()
  navigate.mockClear()
  saveDisplayPreferences({
    density: 'comfortable',
    roomOrder: 'recent',
    seenStyle: 'ticks',
    bubbleAlign: 'own-right'
  })
})

afterEach(() => {
  jest.restoreAllMocks()
  cleanup()
  localStorage.clear()
})

interface Setup {
  repository: InMemoryChatRepository
  analytics: InMemoryAnalytics
}

/** One browser: a repository (the account) and the storage of the page. */
const newAccount = (seen: string[] = []): Setup => {
  const repository = new InMemoryChatRepository({})
  repository.personalizedSeen = seen
  return { repository, analytics: new InMemoryAnalytics() }
}

const open = ({ repository, analytics }: Setup): void => {
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics
  })
  renderWithTheme(
    <I18nProvider lang="en">
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ChatAppProvider value={{ app, accountKey: ACCOUNT, userId: ACCOUNT }}>
          {withToasts(<PersonalizeDialog />)}
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
}

/** Lets the account data answer, then the dialog decide. */
const settled = async (): Promise<void> => {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 30))
  })
}

const dialog = (): Promise<HTMLElement> =>
  screen.findByTestId('personalize-dialog')
const step = (): string =>
  screen.getByTestId('personalize-step').textContent.trim()
const next = (): void => {
  fireEvent.click(screen.getByTestId('personalize-next'))
}
const has = (testId: string): boolean => screen.queryByTestId(testId) !== null

/** Leaves the dialog the way the user does, then opens the page again. */
const closeByDone = (): void => {
  while (has('personalize-next')) next()
  fireEvent.click(screen.getByTestId('personalize-done'))
}

/** The browser of a user who did the first run before this release. */
const didFirstRun = (): void => {
  localStorage.setItem(KEY, '1')
}

describe('a brand-new user', () => {
  it('sees every step, six, beginning with the layout of the list', async () => {
    open(newAccount())

    await dialog()
    expect(step()).toBe('Step 1 of 6')
    expect(has('personalize-comfortable')).toBe(true)
    expect(has('personalize-back')).toBe(false)
  })

  it('goes through the three first steps, then read receipts, the message field and the messages', async () => {
    open(newAccount())
    await dialog()

    next()
    expect(step()).toBe('Step 2 of 6')
    expect(has('personalize-recent')).toBe(true)
    next()
    expect(step()).toBe('Step 3 of 6')
    expect(has('personalize-theme-system')).toBe(true)
    next()
    expect(step()).toBe('Step 4 of 6')
    expect(has('personalize-seen-ticks')).toBe(true)
    next()
    expect(step()).toBe('Step 5 of 6')
    expect(has('personalize-composer-new')).toBe(true)
    next()
    expect(step()).toBe('Step 6 of 6')
    expect(has('personalize-align-own-right')).toBe(true)
    // The last step ends the dialog
    expect(has('personalize-next')).toBe(false)
    expect(has('personalize-done')).toBe(true)
  })
})

describe('a user who did the first run before the update', () => {
  it('sees the dialog with the new steps alone, counted from 1', async () => {
    didFirstRun()
    open(newAccount())

    await dialog()
    expect(step()).toBe('Step 1 of 3')
    expect(has('personalize-seen-ticks')).toBe(true)
    // None of the three first steps is asked again
    expect(has('personalize-comfortable')).toBe(false)
    expect(has('personalize-recent')).toBe(false)
    expect(has('personalize-back')).toBe(false)
  })

  it('goes from the read receipts to the message field to the messages, with no theme step', async () => {
    didFirstRun()
    open(newAccount())
    await dialog()

    next()
    expect(step()).toBe('Step 2 of 3')
    expect(has('personalize-composer-new')).toBe(true)
    next()
    expect(step()).toBe('Step 3 of 3')
    expect(has('personalize-align-own-right')).toBe(true)
    expect(has('personalize-theme-system')).toBe(false)
    expect(has('personalize-done')).toBe(true)
  })

  it('comes back one step with « Back » and finds its choice kept', async () => {
    didFirstRun()
    open(newAccount())
    await dialog()

    fireEvent.click(screen.getByTestId('personalize-seen-names'))
    next()
    fireEvent.click(screen.getByTestId('personalize-back'))

    expect(step()).toBe('Step 1 of 3')
    expect(
      screen.getByTestId<HTMLInputElement>('personalize-seen-names').checked
    ).toBe(true)
  })

  it('is the same for a user whose account holds the three first steps, on a browser that never saw the dialog', async () => {
    open(newAccount(FIRST_RUN))

    await dialog()
    expect(step()).toBe('Step 1 of 3')
    expect(has('personalize-seen-ticks')).toBe(true)
  })

  it('sees the new steps once: « Done » ends them for good', async () => {
    didFirstRun()
    const account = newAccount()
    open(account)
    await dialog()

    closeByDone()
    await waitFor(() => {
      expect(has('personalize-dialog')).toBe(false)
    })
    cleanup()
    open(account)
    await settled()

    expect(has('personalize-dialog')).toBe(false)
  })

  it('sees them once even when closed by the cross on the first step: the steps shown count as seen', async () => {
    didFirstRun()
    const account = newAccount()
    open(account)
    await dialog()

    fireEvent.click(screen.getByTestId('dialog-close'))
    await waitFor(() => {
      expect(has('personalize-dialog')).toBe(false)
    })
    cleanup()
    open(account)
    await settled()

    expect(has('personalize-dialog')).toBe(false)
  })

  it('sees them once when « More options » opens the settings', async () => {
    didFirstRun()
    const account = newAccount()
    open(account)
    await dialog()

    fireEvent.click(screen.getByTestId('personalize-more'))

    expect(navigate).toHaveBeenCalledWith('/settings/appearance')
    cleanup()
    open(account)
    await settled()
    expect(has('personalize-dialog')).toBe(false)
  })
})

describe('a user who has seen every step', () => {
  it('sees nothing on the browser where they finished', async () => {
    const account = newAccount()
    open(account)
    await dialog()
    closeByDone()
    cleanup()

    open(account)
    await settled()

    expect(has('personalize-dialog')).toBe(false)
  })

  it('sees nothing on another browser: the account data says so, and no dialog flashes meanwhile', async () => {
    open(newAccount(ALL_STEPS))

    // Not even before the account data answers
    expect(has('personalize-dialog')).toBe(false)
    await settled()
    expect(has('personalize-dialog')).toBe(false)
  })

  it('sees nothing when the browser holds every step and the account data cannot be read', async () => {
    localStorage.setItem(KEY, JSON.stringify(ALL_STEPS))
    const account = newAccount()
    account.repository.personalizedFails = true
    open(account)

    await settled()

    expect(has('personalize-dialog')).toBe(false)
  })

  it('sees nothing when the browser says so after the account data failed on the way out', async () => {
    const account = newAccount()
    account.repository.personalizedFails = true
    open(account)
    await dialog()
    closeByDone()
    cleanup()

    open(account)
    await settled()

    expect(has('personalize-dialog')).toBe(false)
  })
})

describe('blocked storage', () => {
  it('never shows the dialog, as before: it could not be told apart from a first visit', async () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError')
    })
    open(newAccount())

    await settled()

    expect(has('personalize-dialog')).toBe(false)
  })

  it('never shows it either for a user who did the first run', async () => {
    didFirstRun()
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError')
    })
    open(newAccount())

    await settled()

    expect(has('personalize-dialog')).toBe(false)
  })
})

describe('the choices of the new steps', () => {
  it('saves « Names » for the read receipts at once, and counts it', async () => {
    didFirstRun()
    const account = newAccount()
    open(account)
    await dialog()
    expect(
      screen.getByTestId<HTMLInputElement>('personalize-seen-ticks').checked
    ).toBe(true)

    fireEvent.click(screen.getByTestId('personalize-seen-names'))

    expect(readDisplayPreferences().seenStyle).toBe('names')
    expect(account.analytics.events).toContainEqual({
      name: 'display_setting_changed',
      setting: 'seen_style',
      value: 'names',
      input: 'pointer'
    })
    // Still open: nothing waits for « Done »
    expect(has('personalize-dialog')).toBe(true)
  })

  it('offers Modern and Compact for the message field, no Classic', async () => {
    didFirstRun()
    open(newAccount())
    await dialog()
    next()

    expect(screen.getByRole('radio', { name: 'Modern' })).toBeTruthy()
    expect(screen.getByRole('radio', { name: 'Compact' })).toBeTruthy()
    expect(screen.queryByRole('radio', { name: 'Classic' })).toBeNull()
    expect(has('personalize-composer-classic')).toBe(false)
  })

  it('offers Ticks, Avatars and Names', async () => {
    didFirstRun()
    open(newAccount())
    await dialog()

    for (const choice of ['ticks', 'avatars', 'names'])
      expect(has(`personalize-seen-${choice}`)).toBe(true)
    fireEvent.click(screen.getByTestId('personalize-seen-avatars'))
    expect(readDisplayPreferences().seenStyle).toBe('avatars')
  })

  it('saves « Compact » for the message field in the account at once, and counts it', async () => {
    didFirstRun()
    const account = newAccount()
    open(account)
    await dialog()
    next()
    expect(
      screen.getByTestId<HTMLInputElement>('personalize-composer-new').checked
    ).toBe(true)

    fireEvent.click(screen.getByTestId('personalize-composer-compact'))

    await waitFor(() => {
      expect(account.repository.composerStyle).toBe('compact')
    })
    expect(account.analytics.events).toContainEqual({
      name: 'composer_style_changed',
      style: 'compact',
      input: 'pointer',
      source: 'dialog',
      viewport: '1280-1679',
      screen: '1680-up'
    })
    expect(has('personalize-dialog')).toBe(true)
  })

  it('shows the message field already chosen in the account', async () => {
    didFirstRun()
    const account = newAccount()
    account.repository.composerStyle = 'compact'
    open(account)
    await dialog()
    next()

    await waitFor(() => {
      expect(
        screen.getByTestId<HTMLInputElement>('personalize-composer-compact')
          .checked
      ).toBe(true)
    })
  })

  it('saves « All on the left » for the messages at once, and counts it', async () => {
    didFirstRun()
    const account = newAccount()
    open(account)
    await dialog()
    next()
    next()
    expect(
      screen.getByTestId<HTMLInputElement>('personalize-align-own-right')
        .checked
    ).toBe(true)

    fireEvent.click(screen.getByTestId('personalize-align-left'))

    expect(readDisplayPreferences().bubbleAlign).toBe('left')
    expect(account.analytics.events).toContainEqual({
      name: 'display_setting_changed',
      setting: 'bubble_align',
      value: 'left',
      input: 'pointer'
    })
  })

  it('keeps the choices made once the dialog is closed', async () => {
    didFirstRun()
    const account = newAccount()
    open(account)
    await dialog()
    fireEvent.click(screen.getByTestId('personalize-seen-avatars'))
    next()
    fireEvent.click(screen.getByTestId('personalize-composer-compact'))
    next()
    fireEvent.click(screen.getByTestId('personalize-align-left'))

    fireEvent.click(screen.getByTestId('personalize-done'))

    expect(readDisplayPreferences()).toMatchObject({
      seenStyle: 'avatars',
      bubbleAlign: 'left'
    })
    await waitFor(() => {
      expect(account.repository.composerStyle).toBe('compact')
    })
  })
})

describe('the steps seen, kept', () => {
  it('writes the six steps in the account data when a brand-new user closes the dialog', async () => {
    const account = newAccount()
    open(account)
    await dialog()

    closeByDone()

    await waitFor(() => {
      expect([...account.repository.personalizedSeen].sort()).toEqual(
        [...ALL_STEPS].sort()
      )
    })
  })

  it('writes the first three as seen too when the user closes at once the dialog of the new steps', async () => {
    didFirstRun()
    const account = newAccount()
    open(account)
    await dialog()

    fireEvent.click(screen.getByTestId('dialog-close'))

    await waitFor(() => {
      expect([...account.repository.personalizedSeen].sort()).toEqual(
        [...ALL_STEPS].sort()
      )
    })
  })

  it('writes no step as seen for a brand-new user who closed nothing yet', async () => {
    const account = newAccount()
    open(account)
    await dialog()
    next()

    await settled()

    expect(account.repository.personalizedSeen).toEqual([])
  })

  it('keeps an id that a newer version of the app wrote in the account', async () => {
    const account = newAccount(['from-the-future'])
    open(account)
    await dialog()

    closeByDone()

    await waitFor(() => {
      expect(account.repository.personalizedSeen).toEqual(
        expect.arrayContaining(['from-the-future', ...ALL_STEPS])
      )
    })
  })

  it('shows the dialog to a browser that holds only some steps, with the ones missing', async () => {
    localStorage.setItem(
      KEY,
      JSON.stringify(['density', 'order', 'theme', 'seen-style'])
    )
    open(newAccount())

    await dialog()

    expect(step()).toBe('Step 1 of 2')
    expect(has('personalize-composer-new')).toBe(true)
  })
})

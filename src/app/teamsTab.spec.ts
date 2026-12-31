/** @jest-environment jsdom */
import * as TeamsJsHost from '@/adapters/teams/TeamsJsHost'

import {
  findHostLanguage,
  isHosted,
  isTeamsTab,
  startTeamsTab,
  TEAMS_TIMEOUT_MS
} from './teamsTab'

jest.mock('@/adapters/teams/TeamsJsHost', () => ({
  fetchOpening: jest.fn()
}))
const { fetchOpening } = jest.mocked(TeamsJsHost)

const opening = (
  subPageId: string | null,
  language: string | null = null
): { subPageId: string | null; language: string | null } => ({
  subPageId,
  language
})

const ROOM = '!room:hs.test'
const ownParent = window.parent

function frame(): void {
  Object.defineProperty(window, 'parent', { value: {}, configurable: true })
}

function open(path: string): Promise<void> {
  window.history.replaceState(null, '', path)
  return startTeamsTab()
}

const shownPath = (): string =>
  window.location.pathname + window.location.search

beforeEach(() => {
  window.TEAMS_TAB_ENABLED = 'true'
  fetchOpening.mockResolvedValue(opening(null))
  jest.spyOn(console, 'warn').mockImplementation(() => undefined)
})

afterEach(() => {
  jest.useRealTimers()
  sessionStorage.clear()
  delete window.TEAMS_TAB_ENABLED
  delete (window as { nativeInterface?: unknown }).nativeInterface
  Object.defineProperty(window, 'parent', {
    value: ownParent,
    configurable: true
  })
})

describe('the tab of Twake Chat in Microsoft Teams', () => {
  it('asks Teams for its context when Teams frames the page of the marker', async () => {
    frame()
    await open('/?teams')

    expect(fetchOpening).toHaveBeenCalledTimes(1)
    expect(isTeamsTab()).toBe(true)
    expect(shownPath()).toBe('/')
  })

  it('does the same when Teams loads the page without a frame', async () => {
    Object.assign(window, { nativeInterface: {} })
    await open('/?teams')

    expect(fetchOpening).toHaveBeenCalledTimes(1)
    expect(isTeamsTab()).toBe(true)
  })

  it('opens the room a link of Teams names', async () => {
    frame()
    fetchOpening.mockResolvedValue(opening(ROOM))
    await open('/?teams')

    expect(shownPath()).toBe(`/rooms/${encodeURIComponent(ROOM)}`)
  })

  it('opens the list of the chats when the link names no room', async () => {
    frame()
    fetchOpening.mockResolvedValue(opening('//elsewhere.test'))
    await open('/?teams')

    expect(shownPath()).toBe('/')
  })

  it('stays the tab when the page reloads, on the room it shows', async () => {
    frame()
    fetchOpening.mockResolvedValue(opening(ROOM))
    await open('/?teams')
    await open('/rooms/!other%3Ahs.test')

    expect(fetchOpening).toHaveBeenCalledTimes(2)
    expect(isTeamsTab()).toBe(true)
    expect(shownPath()).toBe('/rooms/!other%3Ahs.test')
  })

  it('starts the chat when Teams refuses', async () => {
    frame()
    fetchOpening.mockRejectedValue(new Error('Initialization Failed.'))
    await open('/?teams')

    expect(isTeamsTab()).toBe(true)
    expect(shownPath()).toBe('/')
  })

  it('starts the chat when Teams does not answer, and leaves its page to the user then', async () => {
    jest.useFakeTimers()
    frame()
    const answer = Promise.withResolvers<ReturnType<typeof opening>>()
    fetchOpening.mockReturnValue(answer.promise)
    const started = open('/?teams')
    await jest.advanceTimersByTimeAsync(TEAMS_TIMEOUT_MS)
    await started
    answer.resolve(opening(ROOM))
    await jest.advanceTimersByTimeAsync(0)

    expect(isTeamsTab()).toBe(true)
    expect(shownPath()).toBe('/')
  })
})

describe('the language of a person whose account sets none', () => {
  beforeEach(() => {
    jest.spyOn(navigator, 'language', 'get').mockReturnValue('en-US')
    fetchOpening.mockResolvedValue(opening(null, 'fr-fr'))
  })

  it('is the one of Teams in the tab', async () => {
    frame()
    await open('/?teams')

    expect(findHostLanguage()).toBe('fr')
  })

  it('is the one of the browser when Teams names none, even after it named one', async () => {
    frame()
    await open('/?teams')
    fetchOpening.mockResolvedValue(opening(null))
    await open('/?teams')

    expect(findHostLanguage()).toBe('en')
  })

  it('is the one of the browser outside Teams', async () => {
    await open('/?teams')

    expect(findHostLanguage()).toBe('en')
  })
})

describe('a page that no sign-in may navigate', () => {
  it('is the tab and every page Twake Space frames, never the client alone', async () => {
    await open('/')
    expect(isHosted()).toBe(false)

    await open('/embed/rooms/!a%3Ahs.test')
    expect(isHosted()).toBe(true)

    frame()
    await open('/?teams')
    expect(isHosted()).toBe(true)
  })
})

describe('the same page anywhere else', () => {
  const page = (): object => ({
    isTab: isTeamsTab(),
    questions: fetchOpening.mock.calls.length,
    path: shownPath()
  })
  const plainPage = (path: string): object => ({
    isTab: false,
    questions: 0,
    path
  })

  it('ignores the marker in a browser', async () => {
    await open('/?teams')

    expect(page()).toEqual(plainPage('/?teams'))
  })

  it('ignores the marker where the deployment has no tab', async () => {
    frame()
    delete window.TEAMS_TAB_ENABLED
    await open('/?teams')

    expect(page()).toEqual(plainPage('/?teams'))
  })

  it.each(['/embed/rooms/!a%3Ahs.test?teams', '/intents?teams'])(
    'ignores the marker of a page Twake Space frames, %s',
    async path => {
      frame()
      await open(path)

      expect(page()).toEqual(plainPage(path))
    }
  )

  it('takes no framed page without the marker for the tab', async () => {
    frame()
    await open('/')

    expect(page()).toEqual(plainPage('/'))
  })
})

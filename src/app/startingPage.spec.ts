/** @jest-environment jsdom */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { STORAGE_KEYS } from '@/domain/extensions'

import { SUPPORTED_LANGUAGES, type SupportedLanguage } from './languages'
import { isTeamsTab, startTeamsTab } from './teamsTab'

jest.mock('@/adapters/teams/TeamsJsHost', () => ({
  fetchOpening: () => Promise.resolve({ subPageId: null, language: 'de-de' })
}))

const PUBLIC = join(__dirname, '../../public')
const SCRIPT = readFileSync(join(PUBLIC, 'starting.js'), 'utf8')
const ownParent = window.parent

const wordsOf = (
  lang: SupportedLanguage
): { loading: string; failed: string } => {
  const { login, inTeams } = JSON.parse(
    readFileSync(join(__dirname, `../locales/${lang}.json`), 'utf8')
  ) as {
    login: { startFailed: string }
    inTeams: { login: { starting: string } }
  }
  return { loading: inTeams.login.starting, failed: login.startFailed }
}

const starting = (): HTMLElement => {
  const page = document.getElementById('starting')
  if (!page) throw new Error('The page of the start is not there')
  return page
}
const shownText = (): string | null =>
  starting().hidden ? null : starting().textContent.trim()

let stopListening = new AbortController()

function frame(): void {
  Object.defineProperty(window, 'parent', { value: {}, configurable: true })
}

function openPage(browserLanguage: string, path = '/?teams'): void {
  window.history.replaceState(null, '', path)
  jest.spyOn(navigator, 'language', 'get').mockReturnValue(browserLanguage)
  document.body.innerHTML = new DOMParser().parseFromString(
    readFileSync(join(PUBLIC, 'index.html'), 'utf8'),
    'text/html'
  ).body.innerHTML
  starting().dataset.words = JSON.stringify(
    Object.fromEntries(SUPPORTED_LANGUAGES.map(lang => [lang, wordsOf(lang)]))
  )
  const listen = window.addEventListener.bind(window)
  jest
    .spyOn(window, 'addEventListener')
    .mockImplementation(
      (
        type: string,
        listener: EventListenerOrEventListenerObject,
        options?: boolean | AddEventListenerOptions
      ) => {
        listen(type, listener, {
          capture: options === true,
          signal: stopListening.signal
        })
      }
    )
  // eslint-disable-next-line @typescript-eslint/no-implied-eval, @typescript-eslint/no-unsafe-call -- runs public/starting.js
  new Function(SCRIPT)()
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  window.TEAMS_TAB_ENABLED = 'true'
  stopListening = new AbortController()
})
afterEach(() => {
  stopListening.abort()
  jest.restoreAllMocks()
  delete window.TEAMS_TAB_ENABLED
  delete (window as { nativeInterface?: unknown }).nativeInterface
  Object.defineProperty(window, 'parent', {
    value: ownParent,
    configurable: true
  })
})

describe('the tab of Teams before the bundle draws it', () => {
  beforeEach(frame)

  it.each(SUPPORTED_LANGUAGES)(
    'says that it loads in the language of the browser (%s)',
    lang => {
      openPage(`${lang}-XX`)

      expect(shownText()).toBe(wordsOf(lang).loading)
      expect(document.documentElement.lang).toBe(lang)
    }
  )

  it('speaks English to a browser in a language that the app does not have', () => {
    openPage('ja-JP')

    expect(shownText()).toBe(wordsOf('en').loading)
  })

  it('takes the language that Teams named at the last start', async () => {
    window.history.replaceState(null, '', '/?teams')
    await startTeamsTab()
    openPage('en-US')

    expect(shownText()).toBe(wordsOf('de').loading)
  })

  it('takes the language and the theme chosen in the settings', () => {
    sessionStorage.setItem(STORAGE_KEYS.teamsLanguage, 'de-de')
    localStorage.setItem(
      STORAGE_KEYS.display,
      JSON.stringify({ language: 'fr' })
    )
    localStorage.setItem('mui-mode', 'dark')
    openPage('en-US')

    expect(shownText()).toBe(wordsOf('fr').loading)
    expect(starting().style.colorScheme).toBe('dark')
  })

  it.each([
    [
      'a bundle that did not arrive',
      () => {
        const script = document.createElement('script')
        document.head.append(script)
        script.dispatchEvent(new Event('error'))
      }
    ],
    [
      'a bundle that the browser cannot read',
      () => {
        window.dispatchEvent(new ErrorEvent('error'))
      }
    ],
    [
      'a start that stopped',
      () => {
        window.dispatchEvent(new Event('unhandledrejection'))
      }
    ]
  ])('says what to do after %s', (_case, fail) => {
    openPage('fr-FR')
    fail()

    expect(shownText()).toBe(wordsOf('fr').failed)
  })

  it('keeps waiting when an image or a style did not arrive', () => {
    openPage('en-US')
    const image = document.createElement('img')
    document.body.append(image)
    image.dispatchEvent(new Event('error'))

    expect(shownText()).toBe(wordsOf('en').loading)
  })
})

describe('the page that speaks before the bundle', () => {
  const mark = (): void => {
    sessionStorage.setItem(STORAGE_KEYS.teamsTab, '1')
  }

  it.each<[string, string, () => void, boolean]>([
    ['the tab that Teams opens', '/?teams', frame, true],
    ['the tab with more in its address', '/?lang=fr&teams=1', frame, true],
    [
      'the tab in a web view of Teams',
      '/?teams',
      () => {
        Object.assign(window, { nativeInterface: {} })
      },
      true
    ],
    [
      'the tab when it reloads',
      '/rooms/!a%3Ahs.test',
      () => {
        frame()
        mark()
      },
      true
    ],
    ['a browser', '/?teams', () => undefined, false],
    ['a browser that kept the mark', '/', mark, false],
    ['a page that another site frames', '/?team=teams', frame, false],
    ['a page of Twake Space', '/embed/rooms/!a%3Ahs.test?teams', frame, false],
    ['the page of the intents', '/intents?teams', frame, false],
    [
      'a deployment without the tab',
      '/?teams',
      () => {
        frame()
        window.TEAMS_TAB_ENABLED = 'false'
      },
      false
    ]
  ])(
    'is the one that the app takes for the tab: %s',
    async (_case, path, prepare, isTab) => {
      prepare()
      openPage('en-US', path)
      const isSpeaking = shownText() !== null
      await startTeamsTab()

      expect({ isSpeaking, isTab: isTeamsTab() }).toEqual({
        isSpeaking: isTab,
        isTab
      })
    }
  )

  it('stays silent elsewhere, after a failure too', () => {
    openPage('en-US', '/')
    window.dispatchEvent(new ErrorEvent('error'))

    expect(shownText()).toBeNull()
  })
})

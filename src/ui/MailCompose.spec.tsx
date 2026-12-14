/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { type ReactElement } from 'react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import {
  type MailComposeEvents,
  type MailComposeOutcome,
  type MailComposer
} from '@/application/ports/MailComposer'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { MailComposeHost, useComposeMail } from './MailCompose'
import { ChatAppProvider } from './chatAppContext'

jest.mock('react-router', () => ({ useLocation: () => ({ pathname: '/' }) }))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
// Inside Twake Space (the /embed/ routes) or Chat on its own
const mockIsEmbedded = jest.fn(() => false)
jest.mock('@/app/embedSignIn', () => ({
  isEmbedded: () => mockIsEmbedded()
}))

const MAIL = 'https://mail.twake.test'
/**
 * How the sign-in to the workplace stack ends, as the Drive picker's does:
 * signed in, refused (popup closed or blocked), or done but still signed out
 */
type SignIn = 'succeeds' | 'fails' | 'staysSignedOut'

/** The composer of Twake Mail, as the port shows it: settled by the test. */
function makeComposer(
  isSignedInAtFirst = true,
  signIn: SignIn = 'succeeds'
): MailComposer & {
  signIn: jest.Mock
  compose: jest.Mock
  stop: jest.Mock
  settle: (outcome: MailComposeOutcome) => void
  fail: () => void
  hideCross: () => void
  ready: () => void
} {
  let isSignedIn = isSignedInAtFirst
  let resolve: (outcome: MailComposeOutcome) => void = () => undefined
  let reject: (error: Error) => void = () => undefined
  let events: MailComposeEvents | null = null
  return {
    isSignedIn: () => isSignedIn,
    signIn: jest.fn(() => {
      if (signIn === 'fails') return Promise.reject(new Error('popup_closed'))
      if (signIn === 'succeeds') isSignedIn = true
      return Promise.resolve()
    }),
    compose: jest.fn(
      (_container: HTMLElement, _draft: unknown, given: MailComposeEvents) => {
        events = given
        return new Promise<MailComposeOutcome>((_resolve, _reject) => {
          resolve = _resolve
          reject = _reject
        })
      }
    ),
    stop: jest.fn(),
    settle: outcome => {
      resolve(outcome)
    },
    fail: () => {
      reject(new Error('not_ready'))
    },
    hideCross: () => {
      events?.onHideCross()
    },
    ready: () => {
      events?.onReady()
    }
  }
}

/** « Send an e-mail » on a profile, as its card offers it */
function SendEmail(): ReactElement {
  const composeMail = useComposeMail()
  return (
    <button
      type="button"
      onClick={() => {
        composeMail('bob@twake.test')
      }}
    >
      Send an e-mail
    </button>
  )
}

function renderHost(
  composer: MailComposer | undefined,
  twakeMailUrl: string | null = MAIL
): InMemoryAnalytics {
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics,
    mailComposer: composer
  })
  renderWithTheme(
    <ChatAppProvider
      value={{
        app,
        accountKey: '@alice:localhost',
        userId: '@alice:localhost',
        twakeMailUrl
      }}
    >
      {withToasts(
        <>
          <MailComposeHost />
          <SendEmail />
        </>
      )}
    </ChatAppProvider>
  )
  return analytics
}

async function openComposer(): Promise<void> {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Send an e-mail' }))
    await Promise.resolve()
  })
}

const TAB = `${MAIL}/mailto/?uri=mailto%3Abob%40twake.test`

describe('Send an e-mail', () => {
  let open: jest.SpyInstance

  beforeEach(() => {
    open = jest.spyOn(window, 'open').mockImplementation(() => null)
  })

  afterEach(() => {
    open.mockRestore()
    mockIsEmbedded.mockReturnValue(false)
  })

  it('on its own, signed in to the workplace, writes in the composer of Twake Mail in a dialog of Chat', async () => {
    const composer = makeComposer()
    const analytics = renderHost(composer)

    await openComposer()

    expect(screen.queryByTestId('mail-compose-dialog')).not.toBe(null)
    expect(open).not.toHaveBeenCalled()
    expect(composer.signIn).not.toHaveBeenCalled()
    expect(analytics.events).toContainEqual(
      expect.objectContaining({
        name: 'profile_email_opened',
        hasTwakeMail: true,
        isInWindow: true
      })
    )
    await act(async () => {
      composer.settle('cancelled')
      await Promise.resolve()
    })
  })

  // Reverses « inside Twake Space, the button keeps opening a new tab » (D65)
  it('inside Twake Space, signed in to the workplace, writes in the composer of Twake Mail in the dialog, not in a tab', async () => {
    mockIsEmbedded.mockReturnValue(true)
    const composer = makeComposer()
    const analytics = renderHost(composer)

    await openComposer()

    expect(open).not.toHaveBeenCalled()
    expect(composer.signIn).not.toHaveBeenCalled()
    expect(screen.queryByTestId('mail-compose-dialog')).not.toBe(null)
    expect(composer.compose).toHaveBeenCalledWith(
      expect.any(HTMLElement),
      { to: ['bob@twake.test'] },
      expect.anything()
    )
    expect(analytics.events).toContainEqual(
      expect.objectContaining({
        name: 'profile_email_opened',
        hasTwakeMail: true,
        isInWindow: true
      })
    )
    await act(async () => {
      composer.settle('cancelled')
      await Promise.resolve()
    })
  })

  /** The one « opened » event of the click */
  function openedEvents(analytics: InMemoryAnalytics): unknown[] {
    return analytics.events.filter(
      event => event.name === 'profile_email_opened'
    )
  }

  // Not signed in to the stack (inside Twake Space before Drive or the
  // Scribe signed the frame in): the button signs in as Drive does, then
  // writes in the dialog (Clément, 2026-11-11)
  it.each([
    ['on its own', false],
    ['inside Twake Space', true]
  ])(
    '%s, not signed in to the workplace, signs in, then writes in the composer of Twake Mail in the dialog, not in a tab',
    async (_where, isInSpace) => {
      mockIsEmbedded.mockReturnValue(isInSpace)
      const composer = makeComposer(false, 'succeeds')
      const analytics = renderHost(composer)

      await openComposer()

      await waitFor(() => {
        expect(screen.queryByTestId('mail-compose-dialog')).not.toBe(null)
      })
      expect(composer.signIn).toHaveBeenCalledTimes(1)
      expect(composer.compose).toHaveBeenCalledWith(
        expect.any(HTMLElement),
        { to: ['bob@twake.test'] },
        expect.anything()
      )
      expect(open).not.toHaveBeenCalled()
      expect(openedEvents(analytics)).toEqual([
        expect.objectContaining({ hasTwakeMail: true, isInWindow: true })
      ])
      await act(async () => {
        composer.settle('cancelled')
        await Promise.resolve()
      })
    }
  )

  // The sign-in refused, or over without a session: a tab opened then is out
  // of the click, the browser blocks it and Chat cannot tell (window.open
  // with « noopener » answers null anyway). A link to Twake Mail instead,
  // one click away, which no browser blocks (orchestrator, 2026-11-11)
  it.each([
    ['on its own', 'is refused', false, 'fails'],
    ['inside Twake Space', 'is refused', true, 'fails'],
    ['on its own', 'ends signed out', false, 'staysSignedOut'],
    ['inside Twake Space', 'ends signed out', true, 'staysSignedOut']
  ] as const)(
    '%s, when the sign-in to the workplace %s, offers a link to Twake Mail and opens no tab',
    async (_where, _how, isInSpace, signIn) => {
      mockIsEmbedded.mockReturnValue(isInSpace)
      const composer = makeComposer(false, signIn)
      const analytics = renderHost(composer)

      await openComposer()

      await waitFor(() => {
        expect(screen.queryByTestId('mail-compose-fallback')).not.toBe(null)
      })
      expect(
        screen
          .getByRole('link', { name: 'profile.openMail' })
          .getAttribute('href')
      ).toBe(TAB)
      expect(open).not.toHaveBeenCalled()
      expect(composer.signIn).toHaveBeenCalledTimes(1)
      expect(screen.queryByTestId('mail-compose-dialog')).toBe(null)
      expect(composer.compose).not.toHaveBeenCalled()
      expect(openedEvents(analytics)).toEqual([
        expect.objectContaining({ hasTwakeMail: true, isInWindow: false })
      ])
    }
  )

  // No sign-in to wait for: the tab opens inside the click, unchanged
  it('with Twake Mail but no composer, opens Twake Mail in a tab inside the click', () => {
    const analytics = renderHost(undefined)

    fireEvent.click(screen.getByRole('button', { name: 'Send an e-mail' }))

    expect(open).toHaveBeenCalledWith(TAB, '_blank', 'noopener')
    expect(screen.queryByTestId('mail-compose-dialog')).toBe(null)
    expect(screen.queryByTestId('mail-compose-fallback')).toBe(null)
    expect(openedEvents(analytics)).toEqual([
      expect.objectContaining({ hasTwakeMail: true, isInWindow: false })
    ])
  })

  it.each([
    ['on its own', false],
    ['inside Twake Space', true]
  ])(
    '%s, without Twake Mail, opens the mail app of the device',
    async (_where, isInSpace) => {
      mockIsEmbedded.mockReturnValue(isInSpace)
      const composer = makeComposer()
      const analytics = renderHost(composer, null)

      await openComposer()

      expect(open).toHaveBeenCalledWith(
        'mailto:bob@twake.test',
        '_blank',
        'noopener'
      )
      expect(composer.compose).not.toHaveBeenCalled()
      expect(composer.signIn).not.toHaveBeenCalled()
      expect(analytics.events).toContainEqual(
        expect.objectContaining({
          name: 'profile_email_opened',
          hasTwakeMail: false,
          isInWindow: false
        })
      )
    }
  )
})

describe('MailComposeHost', () => {
  it('shows the composer of Twake Mail, then says the e-mail was sent', async () => {
    const composer = makeComposer()
    const analytics = renderHost(composer)

    await openComposer()

    expect(screen.queryByTestId('mail-compose-dialog')).not.toBe(null)
    expect(composer.compose).toHaveBeenCalledWith(
      expect.any(HTMLElement),
      { to: ['bob@twake.test'] },
      expect.anything()
    )
    await act(async () => {
      composer.settle('sent')
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(screen.queryByTestId('mail-compose-dialog')).toBe(null)
    })
    expect(screen.getByTestId('mail-compose-outcome').textContent).toContain(
      'profile.mailSent'
    )
    expect(analytics.events).toContainEqual({
      name: 'profile_email_closed',
      outcome: 'sent'
    })
  })

  it('says nothing when the message is left without a draft', async () => {
    const composer = makeComposer()
    renderHost(composer)
    await openComposer()

    await act(async () => {
      composer.settle('cancelled')
      await Promise.resolve()
    })

    await waitFor(() => {
      expect(screen.queryByTestId('mail-compose-dialog')).toBe(null)
    })
    expect(screen.queryByTestId('mail-compose-outcome')).toBe(null)
  })

  it('leaves the closing to Twake Mail once it shows its own close button', async () => {
    const composer = makeComposer()
    renderHost(composer)
    await openComposer()

    act(() => {
      composer.hideCross()
    })
    fireEvent.keyDown(screen.getByTestId('mail-compose-dialog'), {
      key: 'Escape'
    })
    // A click beside the dialog, on its backdrop
    const beside = screen
      .getByTestId('mail-compose-dialog')
      .querySelector('.MuiDialog-container')
    if (!beside) throw new Error('No backdrop')
    fireEvent.mouseDown(beside)
    fireEvent.click(beside)

    expect(screen.queryByTestId('mail-compose-dialog')).not.toBe(null)
    expect(composer.stop).not.toHaveBeenCalled()
    await act(async () => {
      composer.settle('draft')
      await Promise.resolve()
    })
    expect(screen.getByTestId('mail-compose-outcome').textContent).toContain(
      'profile.mailDraft'
    )
  })

  it('closes on Escape while Twake Mail has not shown', async () => {
    const composer = makeComposer()
    renderHost(composer)
    await openComposer()

    fireEvent.keyDown(screen.getByTestId('mail-compose-dialog'), {
      key: 'Escape'
    })

    await waitFor(() => {
      expect(screen.queryByTestId('mail-compose-dialog')).toBe(null)
    })
    expect(composer.stop).toHaveBeenCalled()
  })

  it('writes in one composer, put in the dialog once, and opens none after it closes', async () => {
    const composer = makeComposer()
    renderHost(composer)
    await openComposer()

    expect(composer.compose).toHaveBeenCalledTimes(1)
    expect(composer.compose).toHaveBeenCalledWith(
      expect.any(HTMLElement),
      { to: ['bob@twake.test'] },
      expect.anything()
    )
    fireEvent.keyDown(screen.getByTestId('mail-compose-dialog'), {
      key: 'Escape'
    })
    await waitFor(() => {
      expect(screen.queryByTestId('mail-compose-dialog')).toBe(null)
    })
    expect(composer.compose).toHaveBeenCalledTimes(1)
  })

  // Closed by the user, the composer is gone: what it answers late is not
  // told (no « sent », no link to Twake Mail)
  it.each([
    ['sent', 'mail-compose-outcome'],
    ['fails', 'mail-compose-fallback']
  ] as const)(
    'says nothing when a composer the user closed answers %s late',
    async (answer, toast) => {
      const composer = makeComposer()
      const analytics = renderHost(composer)
      await openComposer()
      fireEvent.keyDown(screen.getByTestId('mail-compose-dialog'), {
        key: 'Escape'
      })
      await waitFor(() => {
        expect(screen.queryByTestId('mail-compose-dialog')).toBe(null)
      })

      await act(async () => {
        if (answer === 'sent') composer.settle('sent')
        else composer.fail()
        await Promise.resolve()
      })

      expect(screen.queryByTestId(toast)).toBe(null)
      expect(
        analytics.events.filter(event => event.name === 'profile_email_closed')
      ).toEqual([])
    }
  )

  it('offers to open Twake Mail when its composer does not show', async () => {
    const composer = makeComposer()
    renderHost(composer)
    await openComposer()

    await act(async () => {
      composer.fail()
      await Promise.resolve()
    })

    await waitFor(() => {
      expect(screen.queryByTestId('mail-compose-dialog')).toBe(null)
    })
    expect(screen.getByTestId('mail-compose-fallback').textContent).toContain(
      'profile.mailUnavailable'
    )
    expect(
      screen
        .getByRole('link', { name: 'profile.openMail' })
        .getAttribute('href')
    ).toBe(`${MAIL}/mailto/?uri=mailto%3Abob%40twake.test`)
  })
})

// The toasts of the e-mail (D374, D636): « sent » goes after the one duration
// of a toast without action; the offer to open Twake Mail carries a link,
// so it stays until closed
describe('the toasts of the e-mail', () => {
  async function wait(ms: number): Promise<void> {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(ms)
    })
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0)
    })
  }

  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('« E-mail sent » goes after the one duration of a toast without action', async () => {
    const composer = makeComposer()
    renderHost(composer)
    await openComposer()
    await act(async () => {
      composer.settle('sent')
      await Promise.resolve()
    })
    await wait(300)
    expect(screen.queryByText('profile.mailSent')).not.toBe(null)
    await wait(3200)
    expect(screen.queryByText('profile.mailSent')).not.toBe(null)
    await wait(1000)
    expect(screen.queryByText('profile.mailSent')).toBe(null)
  })

  it('the offer to open Twake Mail stays until closed, and its Close button closes it', async () => {
    const composer = makeComposer()
    renderHost(composer)
    await openComposer()
    await act(async () => {
      composer.fail()
      await Promise.resolve()
    })
    await wait(300)
    expect(screen.queryByText('profile.mailUnavailable')).not.toBe(null)
    await wait(60_000)
    expect(screen.queryByText('profile.mailUnavailable')).not.toBe(null)
    expect(screen.getByRole('link', { name: 'profile.openMail' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }))
    await wait(300)
    expect(screen.queryByText('profile.mailUnavailable')).toBe(null)
  })
})

// Twake Mail takes a while to show: the dialog says what is loading instead
// of opening blank (Clément, 2026-12-14, as Drive does)
describe('the skeleton of the composer of Twake Mail', () => {
  beforeEach(() => {
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined
    })) as never
  })

  // A failed spec must not leave the composer open for the next one
  let composer: ReturnType<typeof makeComposer>
  beforeEach(() => {
    composer = makeComposer()
  })
  afterEach(async () => {
    await act(async () => {
      composer.settle('cancelled')
      await Promise.resolve()
    })
  })

  const busy = (): string | null =>
    screen.getByTestId('mail-compose-picker').getAttribute('aria-busy')

  it('shows from the opening until the composer is ready, with the address it writes to', async () => {
    renderHost(composer)

    await openComposer()

    expect(screen.getByTestId('mail-compose-skeleton')).not.toBe(null)
    expect(screen.getByText('bob@twake.test')).not.toBe(null)
    expect(busy()).toBe('true')
    expect(
      screen.getByRole('progressbar', { name: 'common.loading' })
    ).not.toBe(null)

    await act(async () => {
      composer.ready()
      await Promise.resolve()
    })

    expect(screen.queryByTestId('mail-compose-skeleton')).toBeNull()
    expect(busy()).toBeNull()
    expect(screen.queryByRole('progressbar')).toBeNull()
    await act(async () => {
      composer.settle('cancelled')
      await Promise.resolve()
    })
  })

  it('shows again at the next opening', async () => {
    renderHost(composer)
    await openComposer()
    await act(async () => {
      composer.ready()
      await Promise.resolve()
    })
    await act(async () => {
      composer.settle('cancelled')
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(screen.queryByTestId('mail-compose-dialog')).toBeNull()
    })

    await openComposer()

    expect(screen.getByTestId('mail-compose-skeleton')).not.toBe(null)
    expect(busy()).toBe('true')
    await act(async () => {
      composer.settle('cancelled')
      await Promise.resolve()
    })
  })

  it('has one close button, which closes the dialog and stops the composer', async () => {
    renderHost(composer)
    await openComposer()

    const CLOSE = 'common.close'
    const close = screen.getAllByRole('button', { name: CLOSE })
    expect(close).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: CLOSE }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(composer.stop).toHaveBeenCalled()
    expect(screen.queryByTestId('mail-compose-skeleton')).toBeNull()
  })

  it('is gone with the dialog once the composer closed', async () => {
    renderHost(composer)
    await openComposer()

    await act(async () => {
      composer.settle('cancelled')
      await Promise.resolve()
    })

    expect(screen.queryByTestId('mail-compose-skeleton')).toBeNull()
  })
})

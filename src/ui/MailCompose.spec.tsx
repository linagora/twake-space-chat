/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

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

import { MailComposeHost, composeMail } from './MailCompose'
import { ChatAppProvider } from './chatAppContext'

jest.mock('react-router', () => ({ useLocation: () => ({ pathname: '/' }) }))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const MAIL = 'https://mail.twake.test'
/** The composer of Twake Mail, as the port shows it: settled by the test. */
function makeComposer(): MailComposer & {
  compose: jest.Mock
  stop: jest.Mock
  settle: (outcome: MailComposeOutcome) => void
  fail: () => void
  hideCross: () => void
} {
  let resolve: (outcome: MailComposeOutcome) => void = () => undefined
  let reject: (error: Error) => void = () => undefined
  let events: MailComposeEvents | null = null
  return {
    isSignedIn: () => true,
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
    }
  }
}

function renderHost(composer: MailComposer): InMemoryAnalytics {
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
        twakeMailUrl: MAIL
      }}
    >
      {withToasts(<MailComposeHost />)}
    </ChatAppProvider>
  )
  return analytics
}

async function openComposer(): Promise<void> {
  await act(async () => {
    composeMail(MAIL, 'bob@twake.test', {
      canCompose: true,
      isEmbedded: false
    })
    await Promise.resolve()
  })
}

describe('composeMail', () => {
  let open: jest.SpyInstance

  beforeEach(() => {
    open = jest.spyOn(window, 'open').mockImplementation(() => null)
  })

  afterEach(() => {
    open.mockRestore()
  })

  it('opens Twake Mail in a tab inside Twake Space, or without the intent', () => {
    expect(
      composeMail(MAIL, 'bob@twake.test', {
        canCompose: true,
        isEmbedded: true
      })
    ).toBe(false)
    expect(
      composeMail(MAIL, 'bob@twake.test', {
        canCompose: false,
        isEmbedded: false
      })
    ).toBe(false)
    expect(open).toHaveBeenCalledWith(
      `${MAIL}/mailto/?uri=mailto%3Abob%40twake.test`,
      '_blank',
      'noopener'
    )
  })

  it('opens the mail app of the device without Twake Mail', () => {
    expect(
      composeMail(null, 'bob@twake.test', {
        canCompose: true,
        isEmbedded: false
      })
    ).toBe(false)
    expect(open).toHaveBeenCalledWith(
      'mailto:bob@twake.test',
      '_blank',
      'noopener'
    )
  })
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

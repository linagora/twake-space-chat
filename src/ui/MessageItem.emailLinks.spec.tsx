/** @jest-environment jsdom */
import { act, fireEvent, screen } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import {
  type MailComposeOutcome,
  type MailComposer
} from '@/application/ports/MailComposer'
import { type Message } from '@/domain/message'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { MailComposeHost } from './MailCompose'
import { MessageItem } from './MessageItem'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined,
  useLocation: () => ({ pathname: '/' })
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const ROOM = '!r'
const MAIL = 'https://mail.twake.test'
const ADDRESS = 'bob.smith+x@linagora.com'

function signedInComposer(): MailComposer & {
  compose: jest.Mock
  close: () => void
} {
  let settle: (outcome: MailComposeOutcome) => void = () => undefined
  return {
    isSignedIn: () => true,
    signIn: () => Promise.resolve(),
    compose: jest.fn(
      () =>
        new Promise<MailComposeOutcome>(resolve => {
          settle = resolve
        })
    ),
    stop: () => undefined,
    close: () => {
      settle('cancelled')
    }
  }
}

function renderMessage(
  overrides: Partial<Message>,
  mail: { twakeMailUrl: string | null; composer?: MailComposer }
): InMemoryAnalytics {
  const analytics = new InMemoryAnalytics()
  const message = aMessage({ id: '$m', ...overrides })
  renderInChatApp(
    <>
      <MailComposeHost />
      <MessageItem
        roomId={ROOM}
        message={message}
        isFirstOfGroup
        isLastOfGroup
      />
    </>,
    new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM })],
      messages: { [ROOM]: [message] }
    }),
    undefined,
    { twakeMailUrl: mail.twakeMailUrl },
    { mailComposer: mail.composer, analytics }
  )
  return analytics
}

const usedEvents = (analytics: InMemoryAnalytics): unknown[] =>
  analytics.events.filter(event => event.name === 'email_address_used')

const mailEvents = (analytics: InMemoryAnalytics): unknown[] =>
  analytics.events.filter(
    event =>
      event.name === 'email_address_used' ||
      event.name === 'profile_email_opened'
  )

let open: jest.SpyInstance

beforeEach(() => {
  stubMediaBrowser()
  open = jest.spyOn(window, 'open').mockImplementation(() => null)
})
afterEach(() => {
  jest.restoreAllMocks()
})

describe('an e-mail address in a message', () => {
  it.each([
    ['a plain text', { text: `write to ${ADDRESS}.`, html: null }],
    [
      'a formatted message',
      {
        text: `write to ${ADDRESS}.`,
        html: `<p>write to <strong>${ADDRESS}</strong>.</p>`
      }
    ]
  ])(
    'writes to it in the composer of Twake Mail on a click, in %s',
    async (_case, body) => {
      const composer = signedInComposer()
      const analytics = renderMessage(body, { twakeMailUrl: MAIL, composer })

      await act(async () => {
        fireEvent.click(screen.getByRole('link', { name: ADDRESS }))
        await Promise.resolve()
      })

      expect(screen.queryByTestId('mail-compose-dialog')).not.toBeNull()
      expect(composer.compose).toHaveBeenCalledWith(
        expect.any(HTMLElement),
        { to: [ADDRESS] },
        expect.anything()
      )
      expect(open).not.toHaveBeenCalled()
      expect(usedEvents(analytics)).toEqual([
        {
          name: 'email_address_used',
          roomId: ROOM,
          action: 'compose',
          input: 'pointer'
        }
      ])
      await act(async () => {
        composer.close()
        await Promise.resolve()
      })
    }
  )

  it('opens the mail app of the device on a click without Twake Mail', async () => {
    const analytics = renderMessage(
      { text: `write to ${ADDRESS}`, html: null },
      { twakeMailUrl: null }
    )

    await act(async () => {
      fireEvent.click(screen.getByRole('link', { name: ADDRESS }))
      await Promise.resolve()
    })

    expect(open).toHaveBeenCalledWith(`mailto:${ADDRESS}`, '_blank', 'noopener')
    expect(usedEvents(analytics)).toEqual([
      expect.objectContaining({ action: 'compose', roomId: ROOM })
    ])
  })

  it('offers « Open in Mail » on a right click, a new message in Twake Mail in a new tab, tracked', () => {
    const analytics = renderMessage(
      { text: `write to ${ADDRESS}`, html: null },
      { twakeMailUrl: MAIL, composer: signedInComposer() }
    )

    fireEvent.contextMenu(screen.getByRole('link', { name: ADDRESS }))
    expect(
      screen.getByRole('menuitem', { name: 'chat.emailCompose' })
    ).toBeTruthy()
    const item = screen.getByRole('menuitem', { name: 'chat.emailOpenInMail' })
    expect(item.getAttribute('href')).toBe(
      `${MAIL}/mailto/?uri=${encodeURIComponent(`mailto:${ADDRESS}`)}`
    )
    expect(item.getAttribute('target')).toBe('_blank')
    fireEvent.click(item)

    expect(usedEvents(analytics)).toEqual([
      {
        name: 'email_address_used',
        roomId: ROOM,
        action: 'open_in_mail',
        input: 'pointer'
      }
    ])
  })

  it('opens « Open in Mail » in the mail app of the device without Twake Mail', () => {
    renderMessage(
      { text: `write to ${ADDRESS}`, html: null },
      { twakeMailUrl: null }
    )

    fireEvent.contextMenu(screen.getByRole('link', { name: ADDRESS }))

    expect(
      screen
        .getByRole('menuitem', { name: 'chat.emailOpenInMail' })
        .getAttribute('href')
    ).toBe(`mailto:${ADDRESS}`)
  })

  it('only follows « Open in Mail » without Twake Mail, composing nothing', async () => {
    const composer = signedInComposer()
    const analytics = renderMessage(
      { text: `write to ${ADDRESS}`, html: null },
      { twakeMailUrl: null, composer }
    )

    fireEvent.contextMenu(screen.getByRole('link', { name: ADDRESS }))
    await act(async () => {
      fireEvent.click(
        screen.getByRole('menuitem', { name: 'chat.emailOpenInMail' })
      )
      await Promise.resolve()
    })

    expect(open).not.toHaveBeenCalled()
    expect(composer.compose).not.toHaveBeenCalled()
    expect(screen.queryByTestId('mail-compose-dialog')).toBeNull()
    expect(mailEvents(analytics)).toEqual([
      {
        name: 'email_address_used',
        roomId: ROOM,
        action: 'open_in_mail',
        input: 'pointer'
      }
    ])
  })

  it.each([
    ['with Twake Mail', MAIL],
    ['without Twake Mail', null]
  ])(
    'counts a click on an address as used from a message, not from a profile, %s',
    async (_case, twakeMailUrl) => {
      const composer = signedInComposer()
      const analytics = renderMessage(
        { text: `write to ${ADDRESS}`, html: null },
        { twakeMailUrl, composer }
      )

      await act(async () => {
        fireEvent.click(screen.getByRole('link', { name: ADDRESS }))
        await Promise.resolve()
      })
      await act(async () => {
        composer.close()
        await Promise.resolve()
      })

      expect(mailEvents(analytics)).toEqual([
        expect.objectContaining({ name: 'email_address_used' })
      ])
    }
  )

  it('writes from « Compose an e-mail » of the menu as from a click', async () => {
    const composer = signedInComposer()
    const analytics = renderMessage(
      { text: `write to ${ADDRESS}`, html: null },
      { twakeMailUrl: MAIL, composer }
    )

    fireEvent.contextMenu(screen.getByRole('link', { name: ADDRESS }))
    await act(async () => {
      fireEvent.click(
        screen.getByRole('menuitem', { name: 'chat.emailCompose' })
      )
      await Promise.resolve()
    })

    expect(composer.compose).toHaveBeenCalledWith(
      expect.any(HTMLElement),
      { to: [ADDRESS] },
      expect.anything()
    )
    expect(usedEvents(analytics)).toEqual([
      expect.objectContaining({ action: 'compose' })
    ])
    await act(async () => {
      composer.close()
      await Promise.resolve()
    })
  })
})

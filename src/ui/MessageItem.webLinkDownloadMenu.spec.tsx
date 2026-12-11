/** @jest-environment jsdom */
// The menu of a message (right click or « … »), Clément, 2026-12-09:
// - a message whose text holds a web link offers « Copy link », which copies
//   that URL; with several links it opens a submenu with one row per URL
//   (the row is the URL); with none the item is not there. The item that
//   copies the link to the message is « Copy message link », so two items
//   never share a label;
// - a message with a file or an image offers « Download », whose submenu has
//   « To Twake Drive » and « To my device »; without Twake Drive « Download »
//   is one plain item that downloads to the device;
// - a file already saved to Twake Drive (Clément, 2026-12-10) shows
//   « See in Drive » in the submenu in place of « To Twake Drive »: it opens
//   the file in Drive, and « To my device » stays.
import { act, fireEvent, screen } from '@testing-library/react'

import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { MessageToolbarFor } from './MessageItem'
import { type MessageActions } from './useMessageActions'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))
// The keys stand for the words: the wording is checked in the locales spec
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const ROOM = '!r'
const ONE = 'https://twake.app/one'
const TWO = 'https://linagora.com/two'

function renderMenu(extra: Partial<MessageActions>): MessageActions {
  stubMediaBrowser()
  const actions: MessageActions = {
    onReact: jest.fn(),
    onRetry: jest.fn(),
    onDiscard: jest.fn(),
    onCopyLink: jest.fn(),
    onCopyWebLink: jest.fn(),
    webLinks: [],
    isPinned: false,
    save: { isSaved: false, onToggle: jest.fn() },
    ...extra
  }
  renderInChatApp(
    <MessageToolbarFor roomId={ROOM} messageId="$m" actions={actions} />,
    new InMemoryChatRepository({ rooms: [aRoom({ id: ROOM })] })
  )
  return actions
}

async function openMenu(): Promise<void> {
  await act(async () => {
    fireEvent.click(await screen.findByTestId('message-more'), { detail: 1 })
    await Promise.resolve()
  })
  await screen.findByRole('menu')
}

/** Rests on a row of the menu: its submenu opens. */
function rest(testId: string): void {
  fireEvent.mouseEnter(screen.getByTestId(testId))
  act(() => {
    jest.advanceTimersByTime(300)
  })
}

beforeEach(() => {
  jest.useFakeTimers()
})
afterEach(() => {
  jest.useRealTimers()
})

describe('« Copy link » of a web link in the message', () => {
  it('one link: the item copies that URL', async () => {
    const actions = renderMenu({ webLinks: [ONE] })
    await openMenu()

    const item = screen.getByTestId('message-copy-web-link')
    expect(item.textContent).toContain('chat.copyWebLink')
    fireEvent.click(item)

    expect(actions.onCopyWebLink).toHaveBeenCalledWith(ONE)
    expect(actions.onCopyLink).not.toHaveBeenCalled()
  })

  it('several links: the item opens a row per URL, a press copies that one', async () => {
    const actions = renderMenu({ webLinks: [ONE, TWO] })
    await openMenu()

    rest('message-copy-web-link')
    const first = screen.getByTestId('message-copy-web-link-0')
    const second = screen.getByTestId('message-copy-web-link-1')
    expect(first.textContent).toContain(ONE)
    expect(second.textContent).toContain(TWO)
    fireEvent.click(second)

    expect(actions.onCopyWebLink).toHaveBeenCalledTimes(1)
    expect(actions.onCopyWebLink).toHaveBeenCalledWith(TWO)
  })

  it('no link: no such item', async () => {
    renderMenu({ webLinks: [] })
    await openMenu()

    expect(screen.queryByTestId('message-copy-web-link')).toBeNull()
  })

  it('the link to the message is its own item, with its own label', async () => {
    const actions = renderMenu({ webLinks: [ONE] })
    await openMenu()

    const toMessage = screen.getByTestId('message-copy-link')
    const web = screen.getByTestId('message-copy-web-link')
    expect(toMessage.textContent).toContain('chat.copyMessageLink')
    expect(toMessage.textContent).not.toContain('chat.copyWebLink')
    expect(web.textContent).not.toBe(toMessage.textContent)
    fireEvent.click(toMessage)
    expect(actions.onCopyLink).toHaveBeenCalled()
  })
})

describe('« Download » of a message with a file', () => {
  it('with Twake Drive: a submenu « To Twake Drive » / « To my device »', async () => {
    const actions = renderMenu({
      onDownload: jest.fn(),
      onSaveToDrive: jest.fn()
    })
    await openMenu()

    const download = screen.getByTestId('message-download')
    expect(download.textContent).toContain('chat.downloadFile')
    // Resting on it shows the two rows: it does not download by itself
    rest('message-download')
    expect(screen.getByTestId('message-download-drive').textContent).toContain(
      'chat.downloadToDrive'
    )
    expect(screen.getByTestId('message-download-device').textContent).toContain(
      'chat.downloadToDevice'
    )
    expect(actions.onDownload).not.toHaveBeenCalled()

    fireEvent.click(screen.getByTestId('message-download-drive'))
    expect(actions.onSaveToDrive).toHaveBeenCalledTimes(1)
    expect(actions.onDownload).not.toHaveBeenCalled()
  })

  it('each row has an icon: the Twake Drive app icon, and a device icon', async () => {
    renderMenu({ onDownload: jest.fn(), onSaveToDrive: jest.fn() })
    await openMenu()

    rest('message-download')
    const drive = screen.getByTestId('message-download-drive')
    const device = screen.getByTestId('message-download-device')
    const driveSvg = drive.querySelector('svg')
    const deviceSvg = device.querySelector('svg')
    expect(driveSvg).not.toBeNull()
    expect(deviceSvg).not.toBeNull()
    expect(driveSvg?.getAttribute('aria-hidden')).toBe('true')
    expect(deviceSvg?.getAttribute('aria-hidden')).toBe('true')
    // The Drive app icon of twake-icons is the one with this gradient
    expect(drive.innerHTML).toContain('drive_svg__a')
    expect(device.innerHTML).not.toContain('drive_svg__a')
  })

  it('« To my device » downloads to the device only', async () => {
    const actions = renderMenu({
      onDownload: jest.fn(),
      onSaveToDrive: jest.fn()
    })
    await openMenu()

    rest('message-download')
    fireEvent.click(screen.getByTestId('message-download-device'))

    expect(actions.onDownload).toHaveBeenCalledTimes(1)
    expect(actions.onSaveToDrive).not.toHaveBeenCalled()
  })

  it('without Twake Drive: one plain item that downloads to the device', async () => {
    const actions = renderMenu({ onDownload: jest.fn() })
    await openMenu()

    rest('message-download')
    expect(screen.queryByTestId('message-download-drive')).toBeNull()
    expect(screen.queryByTestId('message-download-device')).toBeNull()
    fireEvent.click(screen.getByTestId('message-download'))

    expect(actions.onDownload).toHaveBeenCalledTimes(1)
  })

  it('a message without file: no « Download »', async () => {
    renderMenu({})
    await openMenu()

    expect(screen.queryByTestId('message-download')).toBeNull()
  })
})

describe('« Download » of a file already saved to Twake Drive', () => {
  it('« See in Drive » takes the place of « To Twake Drive »', async () => {
    const actions = renderMenu({
      onDownload: jest.fn(),
      onSaveToDrive: jest.fn(),
      onSeeInDrive: jest.fn()
    })
    await openMenu()

    rest('message-download')
    expect(screen.getByTestId('message-see-in-drive').textContent).toContain(
      'chat.seeInDrive'
    )
    expect(screen.queryByTestId('message-download-drive')).toBeNull()
    expect(screen.getByTestId('message-download-device').textContent).toContain(
      'chat.downloadToDevice'
    )

    fireEvent.click(screen.getByTestId('message-see-in-drive'))
    expect(actions.onSeeInDrive).toHaveBeenCalledTimes(1)
    expect(actions.onSaveToDrive).not.toHaveBeenCalled()
    expect(actions.onDownload).not.toHaveBeenCalled()
  })

  it('a file not saved keeps « To Twake Drive » and no « See in Drive »', async () => {
    renderMenu({ onDownload: jest.fn(), onSaveToDrive: jest.fn() })
    await openMenu()

    rest('message-download')
    expect(screen.getByTestId('message-download-drive')).toBeDefined()
    expect(screen.queryByTestId('message-see-in-drive')).toBeNull()
  })

  it('« To my device » still downloads to the device', async () => {
    const actions = renderMenu({
      onDownload: jest.fn(),
      onSaveToDrive: jest.fn(),
      onSeeInDrive: jest.fn()
    })
    await openMenu()

    rest('message-download')
    fireEvent.click(screen.getByTestId('message-download-device'))

    expect(actions.onDownload).toHaveBeenCalledTimes(1)
    expect(actions.onSeeInDrive).not.toHaveBeenCalled()
  })
})

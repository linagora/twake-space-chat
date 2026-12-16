/** @jest-environment jsdom */
// A link to a public share of Twake Drive in a message (`https://<label>-
// drive.<domain>/public?sharecode=<code>`, domain of `TWAKE_DRIVE_URL`) shows
// a card under the text: the name of the file, its kind and size, « Twake
// Drive »; a click opens the share in a new tab. The card replaces the
// preview of the homeserver (a screenshot of Drive): /preview_url is never
// asked for such a link. The card is live: read when the message is shown, by
// the reader's own browser, with the sharecode alone. A message is written by
// anyone: only links on the domain of Drive are read, three cards at most.
// Failure or no Drive configured: no card, the link is previewed as before.
import { screen, waitFor, within } from '@testing-library/react'

import { aMessage } from '@/test/builders'
import {
  FILE,
  FOLDER,
  ROOM,
  STACK,
  card,
  cards,
  linkOf,
  renderMessage,
  settle
} from '@/test/driveCardKit'
import { InMemoryDriveShareReader } from '@/test/fakes/InMemoryDriveShareReader'
import { stubMediaBrowser } from '@/test/renderInChatApp'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))

beforeEach(() => {
  stubMediaBrowser()
})

describe('a link to a public share of Twake Drive in the conversation', () => {
  it('shows the file under the text: name, kind, size and the site', async () => {
    renderMessage()

    const shown = await card()
    expect(within(shown).getByText('report.zip')).toBeTruthy()
    expect(within(shown).getByText(/ZIP/)).toBeTruthy()
    expect(within(shown).getByText(/5\.9\s*MB/)).toBeTruthy()
    expect(within(shown).getByText('Twake Drive')).toBeTruthy()
    // Under the text, which stays, as the other clients read it
    expect(screen.getByText(/Please look at/)).toBeTruthy()
  })

  it('shows a shared folder as a folder', async () => {
    renderMessage({
      text: linkOf('DIR'),
      shares: { [`${STACK} DIR`]: FOLDER }
    })

    const shown = await card()
    expect(within(shown).getByText('Photos')).toBeTruthy()
    expect(within(shown).getByText('Folder')).toBeTruthy()
    expect(within(shown).getByTestId('drive-folder-icon')).toBeTruthy()
  })

  it('says « Dossier » for a folder in French', async () => {
    renderMessage({
      lang: 'fr',
      text: linkOf('DIR'),
      shares: { [`${STACK} DIR`]: FOLDER }
    })

    expect(within(await card()).getByText('Dossier')).toBeTruthy()
  })

  it('shows a file whose kind and size Drive does not tell', async () => {
    renderMessage({
      shares: {
        [`${STACK} FILE`]: { ...FILE, mime: null, size: null }
      }
    })

    const shown = await card()
    expect(within(shown).getByText('report.zip')).toBeTruthy()
    expect(within(shown).getByTestId('drive-file-icon')).toBeTruthy()
  })

  it('opens the share in a new tab, by the link of the message', async () => {
    renderMessage()

    const link = within(await card()).getByRole('link', {
      name: /report\.zip/
    })
    expect(link.getAttribute('href')).toBe(linkOf('FILE'))
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toContain('noopener')
  })

  it('reads a /preview link and a link that ends with a hash as well', async () => {
    const { reader } = renderMessage({
      text: `${linkOf('FILE', 'preview')}#/folder/x`
    })

    await card()
    expect(reader?.asked).toEqual([{ stackUrl: STACK, sharecode: 'FILE' }])
  })

  it('reads the share by its stack and its sharecode, once the message is shown', async () => {
    const { reader } = renderMessage()

    await card()
    expect(reader?.asked).toEqual([{ stackUrl: STACK, sharecode: 'FILE' }])
  })

  it('shows the text at once, before the share is read', async () => {
    const reader = new InMemoryDriveShareReader({ [`${STACK} FILE`]: FILE })
    let release: () => void = () => undefined
    const gate = new Promise<void>(resolve => {
      release = resolve
    })
    const read = reader.readShare.bind(reader)
    reader.readShare = async link => {
      await gate
      return read(link)
    }

    renderMessage({ reader })

    expect(screen.getByText(/Please look at/)).toBeTruthy()
    expect(cards()).toHaveLength(0)
    release()
    expect(await card()).toBeTruthy()
  })

  it('asks Drive once for the same share shown in two messages', async () => {
    const { reader } = renderMessage({
      messages: [
        aMessage({ id: '$1', text: `First ${linkOf('FILE')}` }),
        aMessage({ id: '$2', text: `Again ${linkOf('FILE')}` })
      ]
    })

    await waitFor(() => {
      expect(cards()).toHaveLength(2)
    })
    expect(reader?.asked).toHaveLength(1)
  })

  it('shows no preview of the link, and never asks the homeserver for one', async () => {
    const { repository } = renderMessage()
    const preview = jest.spyOn(repository, 'fetchLinkPreview')

    await card()
    await settle()
    expect(screen.queryByTestId('link-preview')).toBeNull()
    expect(preview).not.toHaveBeenCalledWith(ROOM, linkOf('FILE'))
  })

  it('shows the card in an encrypted room too, asking the homeserver nothing', async () => {
    const { repository } = renderMessage({ encrypted: true })
    const preview = jest.spyOn(repository, 'fetchLinkPreview')

    expect(within(await card()).getByText('report.zip')).toBeTruthy()
    await settle()
    expect(preview).not.toHaveBeenCalled()
    expect(screen.queryByTestId('link-preview')).toBeNull()
  })
})

describe('what the card never does', () => {
  it('leaves the link a plain link when the share is not found', async () => {
    const { repository } = renderMessage({ shares: {} })
    const preview = jest.spyOn(repository, 'fetchLinkPreview')

    await waitFor(() => {
      expect(screen.getByText(/Please look at/)).toBeTruthy()
    })
    await settle()
    expect(cards()).toHaveLength(0)
    expect(screen.getByRole('link', { name: linkOf('FILE') })).toBeTruthy()
    expect(preview).not.toHaveBeenCalledWith(ROOM, linkOf('FILE'))
  })

  it('leaves the link a plain link when Drive cannot be read', async () => {
    const reader = new InMemoryDriveShareReader({ [`${STACK} FILE`]: FILE })
    reader.fails = true
    renderMessage({ reader })

    await waitFor(() => {
      expect(reader.asked.length).toBeGreaterThan(0)
    })
    await settle()
    expect(cards()).toHaveLength(0)
    expect(screen.getByText(/Please look at/)).toBeTruthy()
  })

  it('asks nothing and shows no card without the address of Drive', async () => {
    const { reader } = renderMessage({ driveUrl: null })

    await settle()
    expect(cards()).toHaveLength(0)
    expect(reader?.asked).toEqual([])
  })

  it('shows no card without a reader of Drive', async () => {
    renderMessage({ reader: null })

    await settle()
    expect(cards()).toHaveLength(0)
    expect(screen.getByText(/Please look at/)).toBeTruthy()
  })

  it.each([
    [
      'another domain',
      'https://alice-drive.twake.evil.test/public?sharecode=FILE'
    ],
    [
      'a host that only starts like Drive',
      'https://alice-drive.twake.test.evil.test/public?sharecode=FILE'
    ],
    ['no sharecode', 'https://alice-drive.twake.test/public'],
    ['another path', 'https://alice-drive.twake.test/files?sharecode=FILE']
  ])('reads nothing for %s', async (_, url) => {
    const { reader } = renderMessage({ text: `See ${url}` })

    await settle()
    expect(cards()).toHaveLength(0)
    expect(reader?.asked).toEqual([])
  })

  it('shows no card in a message without a link', async () => {
    renderMessage({ text: 'Nothing to see' })

    await settle()
    expect(cards()).toHaveLength(0)
  })
})

describe('several links to shares in one message', () => {
  const shares = Object.fromEntries(
    ['A', 'B', 'C', 'D'].map(code => [
      `${STACK} ${code}`,
      { ...FILE, name: `file-${code}.zip` }
    ])
  )

  it('shows one card for each, in the order of the text', async () => {
    renderMessage({ shares, text: `${linkOf('B')} then ${linkOf('A')}` })

    await waitFor(() => {
      expect(cards()).toHaveLength(2)
    })
    expect(
      cards().map(shown => within(shown).getByText(/file-\w\.zip/).textContent)
    ).toEqual(['file-B.zip', 'file-A.zip'])
  })

  it('shows at most three cards, and reads no more than three shares', async () => {
    const { reader } = renderMessage({
      shares,
      text: ['A', 'B', 'C', 'D'].map(code => linkOf(code)).join('\n')
    })

    await waitFor(() => {
      expect(cards()).toHaveLength(3)
    })
    await settle()
    expect(cards()).toHaveLength(3)
    expect(reader?.asked.map(({ sharecode }) => sharecode).sort()).toEqual([
      'A',
      'B',
      'C'
    ])
  })

  it('shows one card for a link written twice', async () => {
    renderMessage({ shares, text: `${linkOf('A')} and ${linkOf('A')}#/` })

    await card()
    await settle()
    expect(cards()).toHaveLength(1)
  })
})

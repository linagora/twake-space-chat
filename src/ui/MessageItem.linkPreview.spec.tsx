/** @jest-environment jsdom */
// A message that links three merge requests showed the card of the first one
// alone: the reader took it for the only one, and missed the two others. Each
// web link has its card, three at most: a message is written by anyone, and
// each card is a request to the homeserver.
import { act, screen } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import type { LinkPreview } from '@/application/ports/ChatRepository'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { MessageItem } from './MessageItem'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined,
  useLocation: () => ({ pathname: '/' })
}))

const ROOM = '!room:twake.test'
const ONE = 'https://example.org/1'
const TWO = 'https://example.org/2'
const THREE = 'https://example.org/3'
const FOUR = 'https://example.org/4'

const aPreview = (href: string): LinkPreview => ({
  title: `Page ${href}`,
  description: null,
  siteName: null,
  imageMxc: 'mxc://twake.test/picture',
  imageWidth: 1200,
  imageHeight: 600
})

/** A message of these links; the homeserver knows the pages of `previewed`. */
function renderLinks(
  links: readonly string[],
  previewed: readonly string[] = links,
  preview: (href: string) => LinkPreview = aPreview
): void {
  const message = aMessage({ id: '$m', text: links.join(' and ') })
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM })],
    messages: { [ROOM]: [message] }
  })
  for (const href of previewed) repository.linkPreviews.set(href, preview(href))
  renderInChatApp(
    <I18nProvider lang="en">
      <MessageItem
        roomId={ROOM}
        message={message}
        isFirstOfGroup
        isLastOfGroup
      />
    </I18nProvider>,
    repository
  )
}

/** Where the card and the rows lead, once every page asked for has answered. */
const settled = async (): Promise<void> => {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 50))
  })
}
const hrefs = (testId: string): (string | null)[] =>
  screen.queryAllByTestId(testId).map(el => el.getAttribute('href'))
const cardLinks = async (): Promise<(string | null)[]> => {
  await settled()
  return hrefs('link-preview')
}
const rowLinks = (): (string | null)[] => hrefs('link-preview-row')

describe('the web links of a message', () => {
  beforeEach(() => {
    stubMediaBrowser()
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('show the first as a card and the next as rows of the same frame, in the order of the text', async () => {
    renderLinks([ONE, TWO, THREE])

    expect(await cardLinks()).toEqual([ONE])
    expect(rowLinks()).toEqual([TWO, THREE])
    const frame = screen.getByTestId('link-preview-frame')
    expect(screen.getAllByTestId('link-preview-frame')).toHaveLength(1)
    expect(frame.contains(screen.getByTestId('link-preview'))).toBe(true)
    for (const row of screen.getAllByTestId('link-preview-row'))
      expect(frame.contains(row)).toBe(true)
  })

  it('give the card to the next link when the first page says nothing of itself', async () => {
    renderLinks([ONE, TWO, THREE], [TWO, THREE])

    expect(await cardLinks()).toEqual([TWO])
    expect(rowLinks()).toEqual([THREE])
  })

  it('skip a middle link whose page says nothing', async () => {
    renderLinks([ONE, TWO, THREE], [ONE, THREE])

    expect(await cardLinks()).toEqual([ONE])
    expect(rowLinks()).toEqual([THREE])
  })

  it('have three links at most, and the homeserver is asked no more', async () => {
    const asked = jest.spyOn(
      InMemoryChatRepository.prototype,
      'fetchLinkPreview'
    )
    renderLinks([ONE, TWO, THREE, FOUR])

    expect(await cardLinks()).toEqual([ONE])
    expect(rowLinks()).toEqual([TWO, THREE])
    expect(asked).toHaveBeenCalledTimes(3)
  })

  it('have one entry when the same link is written twice', async () => {
    renderLinks([ONE, ONE, TWO])

    expect(await cardLinks()).toEqual([ONE])
    expect(rowLinks()).toEqual([TWO])
  })

  it('show nothing until every page asked has answered, then the card and rows in the order of the text', async () => {
    let answerOne: (preview: LinkPreview | null) => void = () => undefined
    jest
      .spyOn(InMemoryChatRepository.prototype, 'fetchLinkPreview')
      .mockImplementation((_roomId, url) =>
        url === ONE
          ? new Promise(resolve => {
              answerOne = resolve
            })
          : Promise.resolve(aPreview(url))
      )
    renderLinks([ONE, TWO], [])
    await settled()

    expect(screen.queryByTestId('link-preview-frame')).toBeNull()
    expect(screen.queryByTestId('link-preview')).toBeNull()
    expect(screen.queryByTestId('link-preview-row')).toBeNull()

    answerOne(aPreview(ONE))
    await settled()

    expect(hrefs('link-preview')).toEqual([ONE])
    expect(rowLinks()).toEqual([TWO])
  })

  it('skip a page whose request fails, as one that says nothing', async () => {
    jest
      .spyOn(InMemoryChatRepository.prototype, 'fetchLinkPreview')
      .mockImplementation((_roomId, url) =>
        url === ONE
          ? Promise.reject(new Error('preview_url failed'))
          : Promise.resolve(aPreview(url))
      )
    renderLinks([ONE, TWO, THREE], [])

    expect(await cardLinks()).toEqual([TWO])
    expect(rowLinks()).toEqual([THREE])
  })

  it('put a square or unsized picture beside the text of the card, no banner', async () => {
    renderLinks([ONE], [ONE], href => ({
      ...aPreview(href),
      imageWidth: null,
      imageHeight: null
    }))
    await settled()

    expect(screen.getAllByTestId('link-preview-thumbnail')).toHaveLength(1)
    expect(screen.queryByTestId('link-preview-banner')).toBeNull()
  })

  it('show a card without any picture box when its page has no picture', async () => {
    renderLinks([ONE], [ONE], href => ({
      ...aPreview(href),
      imageMxc: null,
      imageWidth: null,
      imageHeight: null
    }))

    expect(await cardLinks()).toEqual([ONE])
    expect(screen.queryByTestId('link-preview-thumbnail')).toBeNull()
    expect(screen.queryByTestId('link-preview-banner')).toBeNull()
  })

  it('show the card alone for one link, with no row', async () => {
    renderLinks([ONE])

    expect(await cardLinks()).toEqual([ONE])
    expect(screen.queryAllByTestId('link-preview-row')).toHaveLength(0)
  })

  it('show one wide picture, in the card: the rows hold no banner', async () => {
    renderLinks([ONE, TWO, THREE])
    await settled()

    expect(screen.getAllByTestId('link-preview-banner')).toHaveLength(1)
    expect(screen.queryAllByTestId('link-preview-thumbnail')).toHaveLength(0)
  })
})

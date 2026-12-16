/** @jest-environment jsdom */
// A message that links three merge requests showed the card of the first one
// alone: the reader took it for the only one, and missed the two others. Each
// web link has its card, three at most: a message is written by anyone, and
// each card is a request to the homeserver.
import { act, screen } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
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

/** A message of these links; the homeserver knows the pages of `previewed`. */
function renderLinks(
  links: readonly string[],
  previewed: readonly string[] = links
): void {
  const message = aMessage({ id: '$m', text: links.join(' and ') })
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM })],
    messages: { [ROOM]: [message] }
  })
  for (const href of previewed)
    repository.linkPreviews.set(href, {
      title: `Page ${href}`,
      description: null,
      siteName: null,
      imageMxc: 'mxc://twake.test/picture',
      imageWidth: 1200,
      imageHeight: 600
    })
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

/** Where the cards lead, once every page asked for has answered. */
const cardLinks = async (): Promise<(string | null)[]> => {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 50))
  })
  return screen
    .queryAllByTestId('link-preview')
    .map(card => card.getAttribute('href'))
}

describe('the web links of a message', () => {
  beforeEach(() => {
    stubMediaBrowser()
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('have a card each, in the order of the text', async () => {
    renderLinks([ONE, TWO, THREE])

    expect(await cardLinks()).toEqual([ONE, TWO, THREE])
  })

  it('keep their cards when the first page says nothing of itself', async () => {
    renderLinks([ONE, TWO, THREE], [TWO, THREE])

    expect(await cardLinks()).toEqual([TWO, THREE])
  })

  it('have three cards at most, and the homeserver is asked no more', async () => {
    const asked = jest.spyOn(
      InMemoryChatRepository.prototype,
      'fetchLinkPreview'
    )
    renderLinks([ONE, TWO, THREE, FOUR])

    expect(await cardLinks()).toEqual([ONE, TWO, THREE])
    expect(asked).toHaveBeenCalledTimes(3)
  })

  it('have one card when the same link is written twice', async () => {
    renderLinks([ONE, ONE, TWO])

    expect(await cardLinks()).toEqual([ONE, TWO])
  })

  it('show one wide picture at most: the next cards stay small', async () => {
    renderLinks([ONE, TWO, THREE])
    await cardLinks()

    expect(screen.getAllByTestId('link-preview-banner')).toHaveLength(1)
    expect(screen.getAllByTestId('link-preview-thumbnail')).toHaveLength(2)
  })
})

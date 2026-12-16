/** @jest-environment jsdom */
import { fireEvent, screen, waitFor } from '@testing-library/react'

import type * as Mocks from '@/test/chatPaneMocks'
import {
  ME,
  ROOM,
  anInfo,
  channel,
  renderPane,
  setUpChatPaneSpec
} from '@/test/chatPaneSpec'
import { InMemoryForum } from '@/test/fakes/InMemoryForum'

/*
 * Need (D949, Clément 2026-12-16): a room whose `isForum` is true shows the
 * forum in place of the conversation: its posts, a search, « New post », and
 * no message list nor composer. A post opens in the side pane, as a thread
 * root (D3). Any other room is unchanged.
 */

jest.mock(
  'react-router',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').routerMock
)
jest.mock(
  './useI18n',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').i18nMock
)

setUpChatPaneSpec()

async function seeded(): Promise<InMemoryForum> {
  const forum = new InMemoryForum(ME, [ROOM])
  await forum.savePost(ROOM, {
    title: 'Crash on start',
    kind: 'bug',
    text: ''
  })
  return forum
}

describe('a forum room in the conversation pane', () => {
  it('shows the forum, not the conversation', async () => {
    const forum = await seeded()
    renderPane({
      room: channel({ isForum: true }),
      info: anInfo({ name: 'Feedback' }),
      forum
    })

    expect(await screen.findByText('Crash on start')).toBeTruthy()
    expect(screen.getByTestId('forum-search')).toBeTruthy()
    expect(screen.getByTestId('forum-new-post')).toBeTruthy()
    expect(screen.queryByTestId('composer')).toBeNull()
    expect(screen.queryByTestId('composer-input')).toBeNull()
  })

  it('a room that is not a forum shows its conversation', async () => {
    const forum = await seeded()
    renderPane({ room: channel(), info: anInfo(), forum })

    expect(await screen.findByTestId('composer')).toBeTruthy()
    expect(screen.queryByTestId('forum-search')).toBeNull()
  })

  it('a click on a post opens it as a thread', async () => {
    const forum = await seeded()
    const onOpenThread = jest.fn()
    renderPane(
      {
        room: channel({ isForum: true }),
        info: anInfo({ name: 'Feedback' }),
        forum
      },
      { onOpenThread }
    )

    fireEvent.click(await screen.findByText('Crash on start'))

    await waitFor(() => {
      expect(onOpenThread).toHaveBeenCalledWith('$post1', 'pointer')
    })
  })

  it('without a forum port in the deployment it shows an empty forum, not a crash', async () => {
    renderPane({
      room: channel({ isForum: true }),
      info: anInfo({ name: 'Feedback' })
    })

    expect(await screen.findByTestId('forum-empty')).toBeTruthy()
  })
})

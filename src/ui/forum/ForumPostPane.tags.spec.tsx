/** @jest-environment jsdom */
import { screen, within } from '@testing-library/react'

import { InMemoryForum } from '@/test/fakes/InMemoryForum'
import { FORUM_ROOM, ME, renderForum } from '@/test/renderForum'

import { ForumPostPane } from './ForumPostPane'

jest.mock('../toasts', () => ({ showToast: jest.fn() }))
jest.mock('react-router', () => ({
  useNavigate: () => jest.fn(),
  useLocation: () => ({ pathname: '/rooms/!forum:test', search: '', key: 'k' }),
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useParams: () => ({})
}))

const POST = '$post1'

async function open(tags: string[]): Promise<void> {
  const forum = new InMemoryForum(ME, [FORUM_ROOM])
  const saved = await forum.savePost(FORUM_ROOM, {
    title: 'Slow start',
    kind: 'bug',
    text: 'Takes ten seconds',
    tags
  })
  if (!saved.ok || saved.postId !== POST) throw new Error('seed failed')
  renderForum(
    <ForumPostPane roomId={FORUM_ROOM} postId={POST} onClose={jest.fn()} />,
    {
      forum,
      roots: [{ id: POST, text: 'Slow start\n\nTakes ten seconds' }],
      replies: { [POST]: [] }
    }
  )
  await screen.findByRole('heading', { name: 'Slow start' })
}

describe('the card of a post, with tags', () => {
  it('shows the tags of the post', async () => {
    await open(['Android', 'perf'])

    const card = screen.getByTestId('forum-post-card')

    expect(
      within(card)
        .getAllByTestId('forum-post-tag')
        .map(tag => tag.textContent)
    ).toEqual(['Android', 'perf'])
  })

  it('shows no tag for a post without any', async () => {
    await open([])

    expect(screen.queryAllByTestId('forum-post-tag')).toEqual([])
  })
})

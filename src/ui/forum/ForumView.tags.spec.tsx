/** @jest-environment jsdom */
import { fireEvent, screen, within } from '@testing-library/react'

import { type ForumKind } from '@/domain/forum'
import { InMemoryForum } from '@/test/fakes/InMemoryForum'
import { FORUM_ROOM, ME, renderForum } from '@/test/renderForum'

import { ForumView } from './ForumView'

jest.mock('../toasts', () => ({ showToast: jest.fn() }))
jest.mock('react-router', () => ({
  useNavigate: () => jest.fn(),
  useLocation: () => ({ pathname: '/rooms/!forum:test', search: '', key: 'k' }),
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useParams: () => ({})
}))

async function post(
  forum: InMemoryForum,
  title: string,
  tags: string[] = [],
  kind: ForumKind = 'bug'
): Promise<string> {
  const saved = await forum.savePost(FORUM_ROOM, {
    title,
    kind,
    text: '',
    tags
  })
  if (!saved.ok) throw new Error('seed failed')
  return saved.postId
}

async function show(
  seed: (forum: InMemoryForum) => Promise<void>,
  openPostId: string | null = null
): Promise<void> {
  const forum = new InMemoryForum(ME, [FORUM_ROOM])
  await seed(forum)
  renderForum(
    <ForumView
      roomId={FORUM_ROOM}
      roomName="Feedback"
      openPostId={openPostId}
      onOpenPost={jest.fn()}
    />,
    { forum }
  )
}

const rows = (): HTMLElement[] =>
  within(screen.getByRole('list', { name: 'Posts' })).getAllByRole('listitem')
const titles = (): string[] =>
  rows().map(row => within(row).getByTestId('forum-post-title').textContent)
const group = (): HTMLElement =>
  screen.getByRole('group', { name: 'Filter the posts' })

describe('the forum list, with tags', () => {
  it('shows the tags of a post on its row', async () => {
    await show(async forum => {
      await post(forum, 'Slow start', ['Android', 'perf'])
    })

    const row = (await screen.findAllByRole('listitem'))[0]
    if (!row) throw new Error('no row')
    const tags = within(row).getAllByTestId('forum-post-tag')

    expect(tags.map(tag => tag.textContent)).toEqual(['Android', 'perf'])
  })

  it('shows no tag on the row of a post without any', async () => {
    await show(async forum => {
      await post(forum, 'Plain')
    })

    await screen.findByText('Plain')

    expect(screen.queryAllByTestId('forum-post-tag')).toEqual([])
  })

  it('offers the tags found in the posts as filters beside All, Bug, Idea, Open and Closed', async () => {
    await show(async forum => {
      await post(forum, 'One', ['perf', 'Android'])
      await post(forum, 'Two', ['PERF'])
    })
    await screen.findByText('One')

    const names = within(group())
      .getAllByRole('button')
      .map(button => button.textContent)

    expect(names).toEqual([
      'All',
      'Bug',
      'Idea',
      'Open',
      'Closed',
      'Android',
      'perf'
    ])
    expect(screen.getByTestId('forum-filter-tag-android')).toBeTruthy()
    expect(screen.getByTestId('forum-filter-tag-perf')).toBeTruthy()
  })

  it('offers no tag filter while no post has a tag', async () => {
    await show(async forum => {
      await post(forum, 'Plain')
    })
    await screen.findByText('Plain')

    expect(within(group()).getAllByRole('button')).toHaveLength(5)
  })

  it('a tag filter keeps the posts carrying that tag, whatever its case, and All brings the rest back', async () => {
    await show(async forum => {
      await post(forum, 'Slow start', ['Android'])
      await post(forum, 'Dark mode', ['ios'], 'idea')
      await post(forum, 'Plain')
    })
    await screen.findByText('Plain')

    fireEvent.click(within(group()).getByRole('button', { name: 'Android' }))
    expect(titles()).toEqual(['Slow start'])
    expect(
      within(group())
        .getByRole('button', { name: 'Android' })
        .getAttribute('aria-pressed')
    ).toBe('true')

    fireEvent.click(within(group()).getByRole('button', { name: 'ios' }))
    expect(titles()).toEqual(['Dark mode'])

    fireEvent.click(within(group()).getByRole('button', { name: 'All' }))
    expect(titles()).toHaveLength(3)
  })

  it('the statuses filters still work beside the tags', async () => {
    await show(async forum => {
      await post(forum, 'A bug', ['perf'])
      await post(forum, 'An idea', ['perf'], 'idea')
    })
    await screen.findByText('A bug')

    fireEvent.click(within(group()).getByRole('button', { name: 'Idea' }))

    expect(titles()).toEqual(['An idea'])
  })
})

/** @jest-environment jsdom */
import { fireEvent, screen, within } from '@testing-library/react'

import { STORAGE_KEYS } from '@/domain/extensions'
import { type ForumKind, type ForumStatus } from '@/domain/forum'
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

const KEY = `${STORAGE_KEYS.forumHideDone}:${ME}`

async function post(
  forum: InMemoryForum,
  title: string,
  options: {
    status?: ForumStatus
    kind?: ForumKind
    tags?: string[]
  } = {}
): Promise<void> {
  const saved = await forum.savePost(FORUM_ROOM, {
    title,
    kind: options.kind ?? 'bug',
    text: '',
    tags: options.tags ?? []
  })
  if (!saved.ok) throw new Error('seed failed')
  if (options.status)
    await forum.saveStatus(FORUM_ROOM, saved.postId, options.status)
}

function view(
  forum: InMemoryForum,
  lang: 'en' | 'fr' = 'en'
): ReturnType<typeof renderForum> {
  return renderForum(
    <ForumView
      roomId={FORUM_ROOM}
      roomName="Feedback"
      openPostId={null}
      onOpenPost={jest.fn()}
    />,
    { forum, lang }
  )
}

async function show(
  seed: (forum: InMemoryForum) => Promise<void>,
  lang: 'en' | 'fr' = 'en'
): Promise<void> {
  const forum = new InMemoryForum(ME, [FORUM_ROOM])
  await seed(forum)
  view(forum, lang)
}

async function seedMixed(forum: InMemoryForum): Promise<void> {
  await post(forum, 'Shipped bug', { status: 'done', tags: ['perf'] })
  await post(forum, 'Shipped idea', { status: 'done', kind: 'idea' })
  await post(forum, 'Planned bug', { status: 'planned', tags: ['perf'] })
  await post(forum, 'Fresh idea', { kind: 'idea' })
}

const titles = (): string[] =>
  within(screen.getByRole('list', { name: 'Posts' }))
    .queryAllByRole('listitem')
    .map(row => within(row).getByTestId('forum-post-title').textContent)
const toggle = (): HTMLElement => screen.getByTestId('forum-hide-done')
const filterGroup = (): HTMLElement =>
  screen.getByRole('group', { name: 'Filter the posts' })
const press = (name: string): void => {
  fireEvent.click(within(filterGroup()).getByRole('button', { name }))
}

beforeEach(() => {
  localStorage.clear()
})

describe('the forum list, hiding the done posts', () => {
  it('offers a toggle named « Hide done », off by default, with every post listed', async () => {
    await show(seedMixed)
    await screen.findByText('Planned bug')

    expect(screen.getByRole('button', { name: 'Hide done' })).toBe(toggle())
    expect(toggle().getAttribute('aria-pressed')).toBe('false')
    expect(titles()).toHaveLength(4)
  })

  it('keeps the toggle out of the groups of filters and of sorts', async () => {
    await show(seedMixed)
    await screen.findByText('Planned bug')

    expect(toggle()).toBeTruthy()
    expect(within(filterGroup()).queryByTestId('forum-hide-done')).toBeNull()
    expect(
      within(
        screen.getByRole('group', { name: 'Sort the posts' })
      ).queryByTestId('forum-hide-done')
    ).toBeNull()
    expect(within(filterGroup()).getAllByRole('button')).toHaveLength(6)
  })

  it('is named « Masquer les terminés » in French', async () => {
    await show(seedMixed, 'fr')
    await screen.findByText('Planned bug')

    expect(screen.getByRole('button', { name: 'Masquer les terminés' })).toBe(
      toggle()
    )
  })

  it('takes the done posts off the list when pressed, and brings them back when pressed again', async () => {
    await show(seedMixed)
    await screen.findByText('Planned bug')

    fireEvent.click(toggle())
    expect(toggle().getAttribute('aria-pressed')).toBe('true')
    expect(titles().sort()).toEqual(['Fresh idea', 'Planned bug'])

    fireEvent.click(toggle())
    expect(toggle().getAttribute('aria-pressed')).toBe('false')
    expect(titles()).toHaveLength(4)
  })

  it('combines with the filters Bug and Idea and with a tag', async () => {
    await show(seedMixed)
    await screen.findByText('Planned bug')
    fireEvent.click(toggle())

    press('Bug')
    expect(titles()).toEqual(['Planned bug'])
    press('Idea')
    expect(titles()).toEqual(['Fresh idea'])
    press('perf')
    expect(titles()).toEqual(['Planned bug'])
  })

  it('still shows the done posts under the filter Closed while on', async () => {
    await show(seedMixed)
    await screen.findByText('Planned bug')
    fireEvent.click(toggle())

    press('Closed')

    expect(titles().sort()).toEqual(['Shipped bug', 'Shipped idea'])
  })

  it('still finds a done post by a search, and the count of close posts agrees', async () => {
    await show(async forum => {
      await post(forum, 'Dark mode flickers', { status: 'done' })
      await post(forum, 'Notifications never play a sound')
    })
    await screen.findByText('Dark mode flickers')
    fireEvent.click(toggle())
    expect(titles()).toEqual(['Notifications never play a sound'])

    fireEvent.change(screen.getByTestId('forum-search'), {
      target: { value: 'flickering flickers' }
    })

    expect(titles()).toEqual(['Dark mode flickers'])
    expect(screen.getByTestId('forum-notice').textContent).toMatch(
      /Already reported\? 1 close post(?!s)/
    )
  })

  it('shows « no match », not the empty forum, when everything is hidden', async () => {
    await show(async forum => {
      await post(forum, 'Shipped bug', { status: 'done' })
    })
    await screen.findByText('Shipped bug')

    fireEvent.click(toggle())

    expect(titles()).toEqual([])
    expect(screen.getByTestId('forum-no-match')).toBeTruthy()
    expect(screen.queryByTestId('forum-empty')).toBeNull()
  })

  it('does not hide a post tagged « done » that has no such status', async () => {
    await show(async forum => {
      await post(forum, 'Tagged only', { tags: ['done'] })
    })
    await screen.findByText('Tagged only')

    fireEvent.click(toggle())

    expect(titles()).toEqual(['Tagged only'])
  })

  it('is kept for the account under its own key, and removed when turned off', async () => {
    await show(seedMixed)
    await screen.findByText('Planned bug')

    fireEvent.click(toggle())
    expect(localStorage.getItem(KEY)).toBe('1')

    fireEvent.click(toggle())
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('is still on after leaving and coming back, in another forum of the account too', async () => {
    const forum = new InMemoryForum(ME, [FORUM_ROOM])
    await seedMixed(forum)
    view(forum)
    await screen.findByText('Planned bug')
    fireEvent.click(toggle())
    document.body.innerHTML = ''

    view(forum)
    await screen.findByText('Planned bug')

    expect(toggle().getAttribute('aria-pressed')).toBe('true')
    expect(titles().sort()).toEqual(['Fresh idea', 'Planned bug'])
  })

  it('starts on when the account chose it before, and off for another account', async () => {
    localStorage.setItem(KEY, '1')
    localStorage.setItem(`${STORAGE_KEYS.forumHideDone}:@other:test`, '1')
    await show(seedMixed)
    await screen.findByText('Planned bug')
    expect(toggle().getAttribute('aria-pressed')).toBe('true')

    localStorage.clear()
    localStorage.setItem(`${STORAGE_KEYS.forumHideDone}:@other:test`, '1')
    document.body.innerHTML = ''
    await show(seedMixed)
    await screen.findByText('Planned bug')

    expect(toggle().getAttribute('aria-pressed')).toBe('false')
    expect(titles()).toHaveLength(4)
  })

  it('still works when the storage throws', async () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied')
    })
    jest.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('denied')
    })
    await show(seedMixed)
    await screen.findByText('Planned bug')

    fireEvent.click(toggle())
    expect(titles().sort()).toEqual(['Fresh idea', 'Planned bug'])
    fireEvent.click(toggle())
    expect(titles()).toHaveLength(4)

    jest.restoreAllMocks()
  })
})

/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

import { type Forum } from '@/application/ports/Forum'
import { type ForumKind } from '@/domain/forum'
import { InMemoryForum } from '@/test/fakes/InMemoryForum'
import { insetFromPane } from '@/test/insets'
import { FORUM_ROOM, ME, renderForum } from '@/test/renderForum'

import { showToast } from '../toasts'
import { ForumView } from './ForumView'

jest.mock('../toasts', () => ({ showToast: jest.fn() }))

jest.mock('react-router', () => ({
  useNavigate: () => jest.fn(),
  useLocation: () => ({ pathname: '/rooms/!forum:test', search: '', key: 'k' }),
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useParams: () => ({})
}))

const open = jest.fn()

beforeEach(() => {
  open.mockReset()
  jest.mocked(showToast).mockClear()
})

async function post(
  forum: Forum,
  title: string,
  kind: ForumKind = 'bug',
  text = ''
): Promise<string> {
  const saved = await forum.savePost(FORUM_ROOM, { title, kind, text })
  if (!saved.ok) throw new Error('seed failed')
  return saved.postId
}

function mount(
  forum: Forum,
  openPostId: string | null = null,
  lang?: 'fr'
): ReturnType<typeof renderForum> {
  return renderForum(
    <ForumView
      roomId={FORUM_ROOM}
      roomName="Feedback"
      openPostId={openPostId}
      onOpenPost={open}
    />,
    { forum, ...(lang ? { lang } : {}) }
  )
}

async function show(
  seed: (forum: InMemoryForum) => Promise<void> = () => Promise.resolve(),
  lang?: 'fr'
): Promise<{ forum: InMemoryForum }> {
  const forum = new InMemoryForum(ME, [FORUM_ROOM])
  await seed(forum)
  mount(forum, null, lang)
  return { forum }
}

const rows = (): HTMLElement[] =>
  within(screen.getByRole('list', { name: 'Posts' })).getAllByRole('listitem')
const titles = (): string[] =>
  rows().map(row => within(row).getByTestId('forum-post-title').textContent)
const vote = (title: string): HTMLElement =>
  screen.getByRole('button', { name: `Vote for ${title}` })
const search = (): HTMLElement =>
  screen.getByRole('searchbox', { name: /Describe the bug or the idea/ })
const type = (field: HTMLElement, value: string): void => {
  fireEvent.change(field, { target: { value } })
}
const settle = async (): Promise<void> => {
  await act(() => new Promise(resolve => setTimeout(resolve, 0)))
}

describe('the forum room: the list', () => {
  it('shows the name of the room and how many posts it holds', async () => {
    await show(async forum => {
      await post(forum, 'Crash on start')
      await post(forum, 'Dark mode', 'idea')
    })

    const header = await screen.findByTestId('pane-header')
    expect(header.textContent).toContain('Feedback')
    expect(header.textContent).toMatch(/2 posts/)
  })

  it('says « 1 post » for one', async () => {
    await show(async forum => {
      await post(forum, 'Crash on start')
    })

    expect((await screen.findByTestId('pane-header')).textContent).toMatch(
      /1 post(?!s)/
    )
  })

  it('shows each post with its title, kind, status, excerpt, author, replies and a vote', async () => {
    await show(async forum => {
      const id = await post(
        forum,
        'Crash on start',
        'bug',
        'The app closes right after the logo'
      )
      await forum.saveStatus(FORUM_ROOM, id, 'planned')
    })
    await screen.findByText('Crash on start')

    const [row] = rows()
    if (!row) throw new Error('no row')
    expect(within(row).getByTestId('forum-post-kind').textContent).toBe('Bug')
    expect(within(row).getByTestId('forum-post-status').textContent).toBe(
      'Planned'
    )
    expect(row.textContent).toContain('The app closes right after the logo')
    expect(row.textContent).toMatch(/1 reply/)
    expect(row.textContent).toContain(ME)
    expect(vote('Crash on start')).toBeTruthy()
  })

  it('a post of an idea shows the kind « Idea »', async () => {
    await show(async forum => {
      await post(forum, 'Dark mode', 'idea')
    })
    await screen.findByText('Dark mode')

    expect(screen.getByTestId('forum-post-kind').textContent).toBe('Idea')
  })

  it('orders by votes first, the most recent between equals', async () => {
    await show(async forum => {
      await post(forum, 'Old and quiet')
      const popular = await post(forum, 'Popular')
      await post(forum, 'New and quiet')
      forum.voteAs('@a:test', popular)
      forum.voteAs('@b:test', popular)
    })
    await screen.findByText('Popular')

    expect(titles()).toEqual(['Popular', 'New and quiet', 'Old and quiet'])
  })

  it('« Most recent » orders by the last activity, whatever the votes', async () => {
    await show(async forum => {
      const first = await post(forum, 'First')
      await post(forum, 'Second')
      forum.voteAs('@a:test', first)
    })
    await screen.findByText('First')
    expect(titles()[0]).toBe('First')

    fireEvent.click(screen.getByRole('button', { name: 'Most recent' }))

    expect(titles()).toEqual(['Second', 'First'])
    expect(
      screen
        .getByRole('button', { name: 'Most recent' })
        .getAttribute('aria-pressed')
    ).toBe('true')
  })

  it('the filters keep bugs, ideas or what is not done', async () => {
    await show(async forum => {
      await post(forum, 'A bug', 'bug')
      await post(forum, 'An idea', 'idea')
      const done = await post(forum, 'A shipped bug', 'bug')
      await forum.saveStatus(FORUM_ROOM, done, 'done')
    })
    await screen.findByText('A bug')
    const group = screen.getByRole('group', { name: 'Filter the posts' })

    fireEvent.click(within(group).getByRole('button', { name: 'Idea' }))
    expect(titles()).toEqual(['An idea'])

    fireEvent.click(within(group).getByRole('button', { name: 'Bug' }))
    expect(titles().sort()).toEqual(['A bug', 'A shipped bug'])

    fireEvent.click(within(group).getByRole('button', { name: 'Open' }))
    expect(titles().sort()).toEqual(['A bug', 'An idea'])

    fireEvent.click(within(group).getByRole('button', { name: 'All' }))
    expect(titles()).toHaveLength(3)
  })

  it('has a « Closed » filter that keeps the posts with the status done, and only them', async () => {
    await show(async forum => {
      await post(forum, 'A bug', 'bug')
      await post(forum, 'An idea', 'idea')
      const done = await post(forum, 'A shipped bug', 'bug')
      await forum.saveStatus(FORUM_ROOM, done, 'done')
      const planned = await post(forum, 'A planned idea', 'idea')
      await forum.saveStatus(FORUM_ROOM, planned, 'planned')
    })
    await screen.findByText('A bug')
    const group = screen.getByRole('group', { name: 'Filter the posts' })

    fireEvent.click(within(group).getByRole('button', { name: 'Closed' }))

    expect(titles()).toEqual(['A shipped bug'])
    expect(
      within(group)
        .getByRole('button', { name: 'Closed' })
        .getAttribute('aria-pressed')
    ).toBe('true')
  })

  it('keeps the posts done in the default list, marked Done, and out of « Open »', async () => {
    await show(async forum => {
      await post(forum, 'A bug', 'bug')
      const done = await post(forum, 'A shipped bug', 'bug')
      await forum.saveStatus(FORUM_ROOM, done, 'done')
    })
    await screen.findByText('A bug')

    expect(titles().sort()).toEqual(['A bug', 'A shipped bug'])
    expect(
      screen.getAllByTestId('forum-post-status').map(chip => chip.textContent)
    ).toEqual(['Done'])
  })

  it('says no post matches when nothing is closed yet', async () => {
    await show(async forum => {
      await post(forum, 'A bug', 'bug')
    })
    await screen.findByText('A bug')

    fireEvent.click(screen.getByRole('button', { name: 'Closed' }))

    expect(screen.getByTestId('forum-no-match')).toBeTruthy()
  })

  it('opening a post tells which one', async () => {
    const ids: string[] = []
    await show(async forum => {
      ids.push(await post(forum, 'Crash on start'))
    })

    fireEvent.click(await screen.findByText('Crash on start'))

    expect(open).toHaveBeenCalledWith(ids[0], 'pointer')
  })

  it('marks the open post in the list', async () => {
    const forum = new InMemoryForum(ME, [FORUM_ROOM])
    const id = await post(forum, 'Crash on start')
    await post(forum, 'Dark mode', 'idea')
    mount(forum, id)
    await screen.findByText('Crash on start')

    const selected = rows().find(row => row.textContent.includes('Crash'))
    const other = rows().find(row => row.textContent.includes('Dark'))
    const current = (row: HTMLElement | undefined): string | null =>
      row
        ? within(row)
            .getByTestId('forum-post-open')
            .getAttribute('aria-current')
        : null
    expect(current(selected)).toBeTruthy()
    expect(current(other)).toBeNull()
  })
})

describe('the vote', () => {
  it('a vote button is named after its post, and shows its count', async () => {
    await show(async forum => {
      const id = await post(forum, 'Crash on start')
      forum.voteAs('@a:test', id)
      forum.voteAs('@b:test', id)
    })
    await screen.findByText('Crash on start')

    const button = vote('Crash on start')
    expect(button.getAttribute('aria-pressed')).toBe('false')
    expect(button.textContent).toContain('2')
  })

  it('voting presses the button and adds one; voting again takes it back', async () => {
    const { forum } = await show(async seeded => {
      const id = await post(seeded, 'Crash on start')
      seeded.voteAs('@a:test', id)
    })
    await screen.findByText('Crash on start')

    fireEvent.click(vote('Crash on start'))
    await waitFor(() => {
      expect(vote('Crash on start').getAttribute('aria-pressed')).toBe('true')
    })
    expect(vote('Crash on start').textContent).toContain('2')
    expect((await forum.fetchPosts(FORUM_ROOM))[0]?.voted).toBe(true)

    fireEvent.click(vote('Crash on start'))
    await waitFor(() => {
      expect(vote('Crash on start').getAttribute('aria-pressed')).toBe('false')
    })
    expect(vote('Crash on start').textContent).toContain('1')
    expect((await forum.fetchPosts(FORUM_ROOM))[0]?.voted).toBe(false)
  })

  it('voting does not open the post', async () => {
    await show(async forum => {
      await post(forum, 'Crash on start')
    })
    await screen.findByText('Crash on start')

    fireEvent.click(vote('Crash on start'))
    await settle()

    expect(open).not.toHaveBeenCalled()
  })

  it('a vote the server refuses leaves the button as it was and says so in a toast', async () => {
    const { forum } = await show(async seeded => {
      await post(seeded, 'Crash on start')
    })
    forum.saveVote = () =>
      Promise.resolve({ ok: false, error: 'request_failed' })
    await screen.findByText('Crash on start')

    fireEvent.click(vote('Crash on start'))

    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.objectContaining({ isError: true })
      )
    })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(vote('Crash on start').getAttribute('aria-pressed')).toBe('false')
  })
})

describe('searching before posting', () => {
  const seed = async (forum: InMemoryForum): Promise<void> => {
    await post(
      forum,
      'Notifications never play a sound',
      'bug',
      'No sound on desktop'
    )
    await post(forum, 'Notifications grouped by day', 'idea')
    await post(forum, 'Dark mode flickers', 'bug', 'At night')
  }

  it('narrows the list to the close posts and says how many', async () => {
    await show(seed)
    await screen.findByText('Dark mode flickers')

    type(search(), 'flickering flickers')

    expect(titles()).toEqual(['Dark mode flickers'])
    expect(screen.getByTestId('forum-notice').textContent).toMatch(
      /Already reported\? 1 close post(?!s)/
    )
  })

  it('says « 2 close posts » for two', async () => {
    await show(seed)
    await screen.findByText('Dark mode flickers')

    type(search(), 'notifications sound grouped')

    expect(titles().sort()).toEqual([
      'Notifications grouped by day',
      'Notifications never play a sound'
    ])
    expect(screen.getByTestId('forum-notice').textContent).toMatch(
      /Already reported\? 2 close posts/
    )
  })

  it('announces the notice politely to a screen reader', async () => {
    await show(seed)
    await screen.findByText('Dark mode flickers')

    type(search(), 'flickering flickers')
    expect(screen.getByRole('status').textContent).toMatch(/Already reported/)

    type(search(), 'zebra giraffe elephant')
    expect(screen.getByRole('status').textContent).toMatch(/Nothing close/)
  })

  it('with no close post it says so, and the list is empty', async () => {
    await show(seed)
    await screen.findByText('Dark mode flickers')

    type(search(), 'zebra giraffe elephant')

    expect(screen.getByTestId('forum-notice').textContent).toMatch(
      /Nothing close/
    )
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
  })

  it('an emptied search shows the whole list and no notice', async () => {
    await show(seed)
    await screen.findByText('Dark mode flickers')
    type(search(), 'notifications sound')
    expect(titles()).toHaveLength(1)

    type(search(), '')

    expect(titles()).toHaveLength(3)
    expect(screen.queryByTestId('forum-notice')).toBeNull()
  })

  it('does not search before there is something to compare', async () => {
    await show(seed)
    await screen.findByText('Dark mode flickers')

    type(search(), 'no')

    expect(screen.queryByTestId('forum-notice')).toBeNull()
    expect(titles()).toHaveLength(3)
  })

  it('searches from exactly 3 letters', async () => {
    await show(seed)
    await screen.findByText('Dark mode flickers')

    type(search(), 'xyz')

    expect(screen.getByTestId('forum-notice').textContent).toMatch(
      /Nothing close/
    )
  })

  it('the filters still apply to the close posts', async () => {
    await show(seed)
    await screen.findByText('Dark mode flickers')

    type(search(), 'notifications sound grouped')
    fireEvent.click(screen.getByRole('button', { name: 'Idea' }))

    expect(titles()).toEqual(['Notifications grouped by day'])
  })
})

describe('writing a post', () => {
  const openForm = async (): Promise<void> => {
    fireEvent.click(await screen.findByRole('button', { name: 'New post' }))
  }
  const form = (): HTMLElement =>
    screen.getByRole('dialog', { name: 'New post' })
  const titleField = (): HTMLInputElement =>
    within(form()).getByRole<HTMLInputElement>('textbox', { name: 'Title' })
  const send = (): HTMLButtonElement =>
    within(form()).getByRole<HTMLButtonElement>('button', { name: 'Post' })

  it('« New post » opens a form with a title, a kind and a text', async () => {
    await show()
    await openForm()

    expect(titleField()).toBeTruthy()
    expect(within(form()).getByRole('radio', { name: 'Bug' })).toBeTruthy()
    expect(within(form()).getByRole('radio', { name: 'Idea' })).toBeTruthy()
    expect(
      within(form()).getByRole('textbox', { name: 'Description' })
    ).toBeTruthy()
  })

  it('puts the focus on the title when it opens', async () => {
    await show()
    await openForm()

    await waitFor(() => {
      expect(document.activeElement).toBe(titleField())
    })
  })

  it('asks the kind in a radio group named « Kind », Idea checked at first', async () => {
    await show()
    await openForm()

    const group = within(form()).getByRole('radiogroup', { name: 'Kind' })
    expect(
      within(group).getByRole<HTMLInputElement>('radio', { name: 'Idea' })
        .checked
    ).toBe(true)
    expect(
      within(group).getByRole<HTMLInputElement>('radio', { name: 'Bug' })
        .checked
    ).toBe(false)
  })

  it('sends an idea when the kind was left as it was', async () => {
    const { forum } = await show()
    await openForm()

    type(titleField(), 'A plain idea')
    fireEvent.click(send())

    await waitFor(async () => {
      expect((await forum.fetchPosts(FORUM_ROOM))[0]?.kind).toBe('idea')
    })
  })

  it('an empty title cannot be sent, a typed one can', async () => {
    await show()
    await openForm()
    expect(send().disabled).toBe(true)

    type(titleField(), '   ')
    expect(send().disabled).toBe(true)

    type(titleField(), 'The sidebar jumps')
    expect(send().disabled).toBe(false)
  })

  it('sends the post with its title, kind and text, closes, and lists it', async () => {
    const { forum } = await show()
    await openForm()

    type(titleField(), 'Add an export')
    fireEvent.click(within(form()).getByRole('radio', { name: 'Idea' }))
    type(
      within(form()).getByRole('textbox', { name: 'Description' }),
      'As a PDF'
    )
    fireEvent.click(send())

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'New post' })).toBeNull()
    })
    const [saved] = await forum.fetchPosts(FORUM_ROOM)
    expect(saved).toMatchObject({
      title: 'Add an export',
      kind: 'idea',
      body: 'As a PDF'
    })
    expect(await screen.findByText('Add an export')).toBeTruthy()
  })

  it('a title is 200 characters at most: nothing longer goes out', async () => {
    const { forum } = await show()
    await openForm()

    type(titleField(), 'x'.repeat(201))
    if (!send().disabled) fireEvent.click(send())
    await settle()

    const posts = await forum.fetchPosts(FORUM_ROOM)
    expect(posts.every(each => each.title.length <= 200)).toBe(true)
  })

  it('a title of 200 characters goes out whole', async () => {
    const { forum } = await show()
    await openForm()

    type(titleField(), 'y'.repeat(200))
    fireEvent.click(send())

    await waitFor(async () => {
      expect((await forum.fetchPosts(FORUM_ROOM))[0]?.title).toBe(
        'y'.repeat(200)
      )
    })
  })

  it('takes what was typed in the search as the title when nothing was close', async () => {
    await show(async forum => {
      await post(forum, 'Dark mode flickers')
    })
    await screen.findByText('Dark mode flickers')
    type(search(), 'calendar widget missing')
    expect(screen.getByTestId('forum-notice').textContent).toMatch(
      /Nothing close/
    )

    fireEvent.click(screen.getByRole('button', { name: 'New post' }))

    expect(titleField().value).toBe('calendar widget missing')
  })

  it('leaves the title empty when the search found close posts', async () => {
    await show(async forum => {
      await post(forum, 'Dark mode flickers')
    })
    await screen.findByText('Dark mode flickers')
    type(search(), 'flickering flickers')

    fireEvent.click(screen.getByRole('button', { name: 'New post' }))

    expect(titleField().value).toBe('')
  })

  it('Cancel closes the form and sends nothing', async () => {
    const { forum } = await show()
    await openForm()
    type(titleField(), 'Never mind')

    fireEvent.click(within(form()).getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog', { name: 'New post' })).toBeNull()
    expect(await forum.fetchPosts(FORUM_ROOM)).toEqual([])
  })

  it('Escape closes it too', async () => {
    await show()
    await openForm()

    fireEvent.keyDown(form(), { key: 'Escape' })

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'New post' })).toBeNull()
    })
  })

  it('a post the server refuses keeps the form and the words, and says so in a toast', async () => {
    const { forum } = await show()
    forum.savePost = () =>
      Promise.resolve({ ok: false, error: 'request_failed' })
    await openForm()
    type(titleField(), 'Lost words')

    fireEvent.click(send())

    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.objectContaining({ isError: true })
      )
    })
    expect(within(form()).queryByRole('alert')).toBeNull()
    expect(titleField().value).toBe('Lost words')
    expect(send().disabled).toBe(false)
  })
})

describe('the states of the screen', () => {
  it('shows a skeleton, not a text, while the posts are read', () => {
    const forum = new InMemoryForum(ME, [FORUM_ROOM])
    forum.fetchPosts = () => new Promise(() => undefined)
    mount(forum)

    expect(screen.getByRole('status', { name: /Loading/ })).toBeTruthy()
    expect(screen.queryByText(/Loading/)).toBeNull()
    expect(screen.queryByRole('list', { name: 'Posts' })).toBeNull()
  })

  it('an empty forum says so and still offers « New post »', async () => {
    await show()

    const empty = await screen.findByTestId('forum-empty')
    expect(empty.querySelector('img')?.getAttribute('src')).toBeTruthy()
    expect(empty.textContent).not.toBe('')
    expect(screen.getByRole('button', { name: 'New post' })).toBeTruthy()
  })

  it('a filter with nothing in it says no post matches', async () => {
    await show(async forum => {
      await post(forum, 'A bug', 'bug')
    })
    await screen.findByText('A bug')

    fireEvent.click(screen.getByRole('button', { name: 'Idea' }))

    expect(screen.getByTestId('forum-no-match')).toBeTruthy()
  })

  it('a failed read says so and « Retry » reads again', async () => {
    const forum = new InMemoryForum(ME, [FORUM_ROOM])
    await post(forum, 'Crash on start')
    const read = forum.fetchPosts.bind(forum)
    let attempts = 0
    forum.fetchPosts = roomId => {
      attempts += 1
      return attempts === 1
        ? Promise.reject(new Error('offline'))
        : read(roomId)
    }
    mount(forum)

    expect(await screen.findByRole('alert')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))

    expect(await screen.findByText('Crash on start')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('the bar of the search and « New post »', () => {
  it('stands off the edges of the pane, as the header does', async () => {
    await show()
    const button = await screen.findByTestId('forum-new-post')
    const stop = '[data-testid="pane-header"]'

    expect(insetFromPane(button, 'Left', stop)).toBeGreaterThanOrEqual(2)
    expect(insetFromPane(button, 'Right', stop)).toBeGreaterThanOrEqual(2)
    expect(insetFromPane(button, 'Top', stop)).toBeGreaterThanOrEqual(1)
    expect(insetFromPane(search(), 'Left', stop)).toBeGreaterThanOrEqual(2)
  })
})

describe('the controls are named for the analytics (D651)', () => {
  it('each control of the list has its static test id', async () => {
    await show(async forum => {
      await post(forum, 'Crash on start')
    })
    await screen.findByText('Crash on start')

    for (const id of [
      'forum-search',
      'forum-new-post',
      'forum-filter-all',
      'forum-filter-bug',
      'forum-filter-idea',
      'forum-filter-open',
      'forum-filter-closed',
      'forum-sort-votes',
      'forum-sort-recent',
      'forum-post-open',
      'forum-vote'
    ]) {
      expect(screen.getByTestId(id)).toBeTruthy()
    }
  })

  it('each control of the form has its static test id', async () => {
    await show()
    fireEvent.click(await screen.findByTestId('forum-new-post'))

    for (const id of [
      'forum-form-title',
      'forum-form-kind-bug',
      'forum-form-kind-idea',
      'forum-form-text',
      'forum-form-submit',
      'forum-form-cancel'
    ]) {
      expect(screen.getByTestId(id)).toBeTruthy()
    }
  })
})

describe('in French', () => {
  it('speaks French: the button, the filters, the sorts, the vote and the status', async () => {
    await show(async forum => {
      const id = await post(forum, 'Plantage au démarrage')
      await forum.saveStatus(FORUM_ROOM, id, 'planned')
    }, 'fr')
    await screen.findByText('Plantage au démarrage')

    expect(screen.getByRole('button', { name: 'Nouveau post' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Plus votés' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Plus récents' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Tous' })).toBeTruthy()
    expect(screen.getByTestId('forum-post-status').textContent).toBe('Prévu')
    expect(
      screen.getByRole('button', { name: /Voter pour.*Plantage au démarrage/ })
    ).toBeTruthy()
  })
})

describe('the forum, read where the user is', () => {
  const hasFocus = jest.spyOn(document, 'hasFocus')

  beforeEach(() => {
    hasFocus.mockReturnValue(false)
  })

  afterAll(() => {
    hasFocus.mockRestore()
  })

  const comeBack = (): void => {
    act(() => {
      hasFocus.mockReturnValue(true)
      window.dispatchEvent(new Event('focus'))
    })
  }

  it('reads the main timeline up to its end once the user is there', async () => {
    const forum = new InMemoryForum(ME, [FORUM_ROOM])
    await post(forum, 'Crash on start')
    const { app } = mount(forum)
    const readOnScreen = jest
      .spyOn(app.rooms, 'readOnScreen')
      .mockResolvedValue({ ok: true })
    await screen.findByRole('list', { name: 'Posts' })

    comeBack()

    await waitFor(() => {
      expect(readOnScreen).toHaveBeenCalledWith(
        FORUM_ROOM,
        expect.objectContaining({ threadId: 'main', isAtEnd: true })
      )
    })
  })

  it('reads nothing while the user is not there', async () => {
    const forum = new InMemoryForum(ME, [FORUM_ROOM])
    await post(forum, 'Crash on start')
    const { app } = mount(forum)
    const readOnScreen = jest
      .spyOn(app.rooms, 'readOnScreen')
      .mockResolvedValue({ ok: true })
    await screen.findByRole('list', { name: 'Posts' })
    await settle()
    await act(() => new Promise(resolve => setTimeout(resolve, 400)))

    expect(readOnScreen).not.toHaveBeenCalled()
  })
})

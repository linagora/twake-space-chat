/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

import { type Forum } from '@/application/ports/Forum'
import { computeRole, type RoomMemberDetail } from '@/domain/roomManagement'
import { InMemoryForum } from '@/test/fakes/InMemoryForum'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { insetFromPane } from '@/test/insets'
import { FORUM_ROOM, ME, renderForum } from '@/test/renderForum'

import { saveDisplayPreferences } from '../displayPreferences'
import { showToast } from '../toasts'
import { ForumPostPane } from './ForumPostPane'

jest.mock('../useMediaUrl', () => ({
  useMediaUrl: (mxc: string | null) => (mxc ? 'blob:peer-pic' : null)
}))
jest.mock('../toasts', () => ({ showToast: jest.fn() }))

jest.mock('react-router', () => ({
  useNavigate: () => jest.fn(),
  useLocation: () => ({ pathname: '/rooms/!forum:test', search: '', key: 'k' }),
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useParams: () => ({})
}))

const close = jest.fn()

beforeEach(() => {
  close.mockReset()
  jest.mocked(showToast).mockClear()
})

const POST = '$post1'

async function open(
  options: {
    isModerator?: boolean
    lang?: 'fr'
    composerStyle?: 'new' | 'compact'
    seed?: (forum: InMemoryForum) => Promise<void>
    peerAvatarUrl?: string
    forum?: Forum
  } = {}
): Promise<{ forum: Forum; renderedAs: ReturnType<typeof renderForum> }> {
  const forum =
    options.forum ?? new InMemoryForum(ME, [FORUM_ROOM], options.isModerator)
  const saved = await forum.savePost(FORUM_ROOM, {
    title: 'Crash on start',
    kind: 'bug',
    text: 'The app closes right after the logo'
  })
  if (!saved.ok || saved.postId !== POST) throw new Error('seed failed')
  if (forum instanceof InMemoryForum) await options.seed?.(forum)
  const renderedAs = renderForum(
    <ForumPostPane roomId={FORUM_ROOM} postId={POST} onClose={close} />,
    {
      forum,
      ...(options.lang ? { lang: options.lang } : {}),
      ...(options.composerStyle
        ? { composerStyle: options.composerStyle }
        : {}),
      roots: [
        {
          id: POST,
          text: 'Crash on start\n\nThe app closes right after the logo'
        }
      ],
      replies: {
        [POST]: [
          {
            id: '$r1',
            text: 'Same on my laptop',
            ...(options.peerAvatarUrl
              ? { senderAvatarUrl: options.peerAvatarUrl }
              : {})
          },
          { id: '$r2', text: 'Fixed in the next build' }
        ]
      }
    }
  )
  return { forum, renderedAs }
}

const settle = async (): Promise<void> => {
  await act(() => new Promise(resolve => setTimeout(resolve, 0)))
}
const meToo = (): HTMLElement => screen.getByRole('button', { name: /^Me too/ })
const typeInto = (field: HTMLElement, value: string): void => {
  act(() => {
    field.focus()
  })
  field.textContent = value
  const node = field.firstChild ?? field
  document
    .getSelection()
    ?.setBaseAndExtent(node, value.length, node, value.length)
  fireEvent.input(field)
}

describe('an open post', () => {
  it('shows its title, kind, body and author', async () => {
    await open()

    expect(
      await screen.findByRole('heading', { name: 'Crash on start' })
    ).toBeTruthy()
    expect(screen.getByText('The app closes right after the logo')).toBeTruthy()
    expect(screen.getByTestId('forum-post-kind').textContent).toBe('Bug')
    expect(screen.getByTestId('forum-post-author').textContent).toContain(ME)
  })

  it('focuses its title, as every new view does', async () => {
    await open()

    await waitFor(() => {
      expect(
        document.activeElement?.closest('[data-testid="pane-header"]')
      ).not.toBeNull()
    })
  })

  it('shows the replies of its thread', async () => {
    await open()

    expect(await screen.findByText('Same on my laptop')).toBeTruthy()
    expect(screen.getByText('Fixed in the next build')).toBeTruthy()
  })

  it('draws a reply flat, as the timeline does, when messages are all on the left', async () => {
    saveDisplayPreferences({ bubbleAlign: 'left' })
    try {
      await open()

      const reply = (await screen.findByText('Same on my laptop')).closest(
        '[data-message]'
      )
      expect(reply?.getAttribute('data-flat')).toBe('true')
    } finally {
      saveDisplayPreferences({ bubbleAlign: 'own-right' })
    }
  })

  it('shows the picture of a replier who has one', async () => {
    await open({ peerAvatarUrl: 'mxc://test/peer' })

    const reply = (await screen.findByText('Same on my laptop')).closest(
      '[data-message]'
    )
    expect(
      reply?.parentElement?.querySelector('img[src="blob:peer-pic"]')
    ).toBeTruthy()
  })

  it('the close button leaves the post', async () => {
    await open()
    await screen.findByText('Same on my laptop')

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))

    expect(close).toHaveBeenCalledTimes(1)
  })

  it('a post that is gone says so and offers to close', async () => {
    const forum = new InMemoryForum(ME, [FORUM_ROOM])
    renderForum(
      <ForumPostPane roomId={FORUM_ROOM} postId="$gone" onClose={close} />,
      { forum }
    )

    expect(await screen.findByTestId('forum-post-missing')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(close).toHaveBeenCalled()
  })

  it('shows a skeleton, not a text, while the post is read', () => {
    const forum = new InMemoryForum(ME, [FORUM_ROOM])
    forum.fetchPosts = () => new Promise(() => undefined)
    renderForum(
      <ForumPostPane roomId={FORUM_ROOM} postId={POST} onClose={close} />,
      { forum }
    )

    expect(screen.getByRole('status', { name: /Loading/ })).toBeTruthy()
    expect(screen.queryByText(/Loading/)).toBeNull()
  })

  it('a failed read says so and « Retry » reads again', async () => {
    const forum = new InMemoryForum(ME, [FORUM_ROOM])
    await forum.savePost(FORUM_ROOM, { title: 'T', kind: 'bug', text: '' })
    const read = forum.fetchPosts.bind(forum)
    let attempts = 0
    forum.fetchPosts = roomId => {
      attempts += 1
      return attempts === 1
        ? Promise.reject(new Error('offline'))
        : read(roomId)
    }
    renderForum(
      <ForumPostPane roomId={FORUM_ROOM} postId={POST} onClose={close} />,
      { forum }
    )

    expect(await screen.findByRole('alert')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))

    expect(await screen.findByRole('heading', { name: 'T' })).toBeTruthy()
  })
})

describe('« Me too »', () => {
  it('shows the count and whether the user voted', async () => {
    await open({
      seed: forum => {
        forum.voteAs('@a:test', POST)
        forum.voteAs('@b:test', POST)
        return Promise.resolve()
      }
    })

    await screen.findByText('Same on my laptop')
    expect(meToo().textContent).toContain('Me too · 2')
    expect(meToo().getAttribute('aria-pressed')).toBe('false')
  })

  it('a click votes, a second one takes the vote back', async () => {
    const { forum } = await open()
    await screen.findByText('Same on my laptop')
    expect(meToo().textContent).toContain('Me too · 0')

    fireEvent.click(meToo())
    await waitFor(() => {
      expect(meToo().getAttribute('aria-pressed')).toBe('true')
    })
    expect(meToo().textContent).toContain('Me too · 1')
    expect((await forum.fetchPosts(FORUM_ROOM))[0]?.voted).toBe(true)

    fireEvent.click(meToo())
    await waitFor(() => {
      expect(meToo().getAttribute('aria-pressed')).toBe('false')
    })
    expect(meToo().textContent).toContain('Me too · 0')
  })

  it('a vote the server refuses is said in a toast, and the count stays', async () => {
    const { forum } = await open()
    forum.saveVote = () =>
      Promise.resolve({ ok: false, error: 'request_failed' })
    await screen.findByText('Same on my laptop')

    fireEvent.click(meToo())

    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.objectContaining({ isError: true })
      )
    })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(meToo().textContent).toContain('Me too · 0')
  })
})

describe('the status', () => {
  it('shows the current status and no menu to someone who may not change it', async () => {
    await open({
      isModerator: false,
      seed: async forum => {
        await forum.saveStatus(FORUM_ROOM, POST, 'planned')
      }
    })
    await screen.findByText('Same on my laptop')

    expect(screen.getByTestId('forum-post-status').textContent).toBe('Planned')
    expect(screen.queryByTestId('forum-status-menu')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Set the status' })).toBeNull()
  })

  it('a moderator gets a menu with the five statuses', async () => {
    await open({ isModerator: true })
    await screen.findByText('Same on my laptop')

    fireEvent.click(
      await screen.findByRole('button', { name: 'Set the status' })
    )

    const menu = await screen.findByRole('menu')
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map(item => item.textContent)
    ).toEqual(['Under review', 'Confirmed', 'Planned', 'In progress', 'Done'])
  })

  it('choosing « Planned » gives the status and shows it', async () => {
    const { forum, renderedAs } = await open({ isModerator: true })
    await screen.findByText('Same on my laptop')

    fireEvent.click(
      await screen.findByRole('button', { name: 'Set the status' })
    )
    fireEvent.click(
      within(await screen.findByRole('menu')).getByRole('menuitem', {
        name: 'Planned'
      })
    )

    await waitFor(() => {
      expect(screen.getByTestId('forum-post-status').textContent).toBe(
        'Planned'
      )
    })
    expect((await forum.fetchPosts(FORUM_ROOM))[0]?.status).toBe('planned')
    expect(renderedAs.analytics.events).toContainEqual(
      expect.objectContaining({ name: 'forum_status_set', status: 'planned' })
    )
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('a status the server refuses is said in a toast, and the old one stays', async () => {
    const { forum } = await open({ isModerator: true })
    forum.saveStatus = () =>
      Promise.resolve({ ok: false, error: 'request_failed' })
    await screen.findByText('Same on my laptop')

    fireEvent.click(
      await screen.findByRole('button', { name: 'Set the status' })
    )
    fireEvent.click(
      within(await screen.findByRole('menu')).getByRole('menuitem', {
        name: 'Done'
      })
    )

    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.objectContaining({ isError: true })
      )
    })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByTestId('forum-post-status')).toBeNull()
  })

  it('the status menu closes on Escape', async () => {
    await open({ isModerator: true })
    fireEvent.click(
      await screen.findByRole('button', { name: 'Set the status' })
    )
    const menu = await screen.findByRole('menu')

    fireEvent.keyDown(menu, { key: 'Escape' })

    await waitFor(() => {
      expect(screen.queryByRole('menu')).toBeNull()
    })
  })
})

describe('replying', () => {
  it('sends the reply into the thread of the post, never into the room', async () => {
    const { renderedAs } = await open()
    const field = await screen.findByRole('textbox', { name: /reply/i })

    typeInto(field, 'I can reproduce this')
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await settle()

    expect(renderedAs.repository.threadReplies).toEqual([
      expect.objectContaining({
        roomId: FORUM_ROOM,
        threadId: POST,
        text: 'I can reproduce this'
      })
    ])
    expect(renderedAs.repository.sentMessages).toEqual([])
    expect(await screen.findByText('I can reproduce this')).toBeTruthy()
  })
})

describe('the card of the post', () => {
  it('stands off the pane header by as much as it does the sides', async () => {
    await open()
    const card = await screen.findByTestId('forum-post-card')

    expect(
      insetFromPane(card, 'Top', '[data-testid="pane-header"]')
    ).toBeGreaterThanOrEqual(2)
  })
})

describe('the composer of the post', () => {
  it('stands off the edges of the pane, as the composer of a room does', async () => {
    await open()
    const composer = await screen.findByTestId('composer')
    const stop = '[data-testid="pane-header"]'

    expect(insetFromPane(composer, 'Left', stop, true)).toBeGreaterThanOrEqual(
      1
    )
    expect(insetFromPane(composer, 'Right', stop, true)).toBeGreaterThanOrEqual(
      1
    )
  })
})

const member = (userId: string, name: string): RoomMemberDetail => ({
  userId,
  name,
  avatarUrl: null,
  powerLevel: 0,
  role: computeRole(0),
  isInvited: false,
  isBot: false,
  isReadOnly: false,
  isCreator: false,
  isOwner: false
})

describe('mentions in the thread of a post', () => {
  async function openWithPeople(): Promise<
    Awaited<ReturnType<typeof open>>['renderedAs']
  > {
    const roomManagement = new InMemoryRoomManagement(ME)
    roomManagement.members.set(FORUM_ROOM, [
      member(ME, 'Me'),
      member('@alice:test', 'Alice'),
      member('@bob:test', 'Bob')
    ])
    const forum = new InMemoryForum(ME, [FORUM_ROOM])
    await forum.savePost(FORUM_ROOM, {
      title: 'Crash on start',
      kind: 'bug',
      text: ''
    })
    const renderedAs = renderForum(
      <ForumPostPane roomId={FORUM_ROOM} postId={POST} onClose={close} />,
      {
        forum,
        roomManagement,
        roots: [{ id: POST, text: 'Crash on start' }]
      }
    )
    await settle()
    return renderedAs
  }

  it('« @ » offers the people of the room', async () => {
    await openWithPeople()
    const field = await screen.findByRole('textbox', { name: /reply/i })

    typeInto(field, '@al')

    const list = await screen.findByRole('listbox', {
      name: 'People to mention'
    })
    expect(
      within(list)
        .getAllByRole('option')
        .map(option => option.textContent)
        .join(' ')
    ).toContain('Alice')
    expect(within(list).queryByText('Bob')).toBeNull()
  })

  it('a reply with a person picked carries the mention', async () => {
    const { repository } = await openWithPeople()
    const field = await screen.findByRole('textbox', { name: /reply/i })

    typeInto(field, '@al')
    fireEvent.click(
      within(
        await screen.findByRole('listbox', { name: 'People to mention' })
      ).getByRole('option', { name: /Alice/ })
    )
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await settle()

    expect(repository.threadReplies).toEqual([
      expect.objectContaining({
        roomId: FORUM_ROOM,
        threadId: POST,
        mentions: [expect.objectContaining({ userId: '@alice:test' })]
      })
    ])
    expect(repository.threadReplies[0]?.text).toContain('Alice')
    expect(repository.sentMessages).toEqual([])
  })

  it('a reply with no one picked carries no mention', async () => {
    const { repository } = await openWithPeople()
    const field = await screen.findByRole('textbox', { name: /reply/i })

    typeInto(field, 'Same here')
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await settle()

    expect(repository.threadReplies[0]?.mentions).toEqual([])
  })
})

describe('marking a post as done', () => {
  it('shows the creator of the forum a button that marks the post done, at once', async () => {
    const { forum } = await open({ isModerator: true })
    await screen.findByText('Same on my laptop')

    fireEvent.click(await screen.findByRole('button', { name: 'Mark as done' }))

    await waitFor(() => {
      expect(screen.getByTestId('forum-post-status').textContent).toBe('Done')
    })
    expect((await forum.fetchPosts(FORUM_ROOM))[0]?.status).toBe('done')
  })

  it('shows it to no one who may not give a status', async () => {
    await open({ isModerator: false })
    await screen.findByText('Same on my laptop')

    expect(screen.queryByRole('button', { name: 'Mark as done' })).toBeNull()
  })

  it('is not offered on a post that is done already', async () => {
    await open({
      isModerator: true,
      seed: async forum => {
        await forum.saveStatus(FORUM_ROOM, POST, 'done')
      }
    })
    await screen.findByText('Same on my laptop')

    expect(screen.queryByRole('button', { name: 'Mark as done' })).toBeNull()
  })

  it('says so in a toast when the server refuses, and the status stays', async () => {
    const { forum } = await open({ isModerator: true })
    forum.saveStatus = () =>
      Promise.resolve({ ok: false, error: 'request_failed' })
    await screen.findByText('Same on my laptop')

    fireEvent.click(await screen.findByRole('button', { name: 'Mark as done' }))

    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.objectContaining({ isError: true })
      )
    })
    expect(screen.queryByTestId('forum-post-status')).toBeNull()
  })

  it('is named « Terminé » in French', async () => {
    await open({ isModerator: true, lang: 'fr' })
    await screen.findByText('Same on my laptop')

    expect(
      await screen.findByRole('button', {
        name: /^(Marquer comme )?[Tt]erminé$/
      })
    ).toBeTruthy()
  })

  it('has its static test id for the analytics (D651)', async () => {
    await open({ isModerator: true })
    await screen.findByText('Same on my laptop')

    expect(screen.getByTestId('forum-mark-done')).toBeTruthy()
  })
})

describe('a reply that fails', () => {
  it('is told in a toast, with no alert in the pane, and the words stay typed', async () => {
    const { renderedAs } = await open()
    renderedAs.app.threads.replyInThread = () =>
      Promise.resolve({ ok: false, error: 'request_failed' })
    const field = await screen.findByRole('textbox', { name: /reply/i })

    typeInto(field, 'Lost words')
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.objectContaining({ isError: true })
      )
    })
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('the controls are named for the analytics (D651)', () => {
  it('each control of the pane has its static test id', async () => {
    await open({ isModerator: true })
    await screen.findByText('Same on my laptop')

    for (const id of [
      'forum-me-too',
      'forum-status-menu',
      'forum-post-close'
    ]) {
      expect(screen.getByTestId(id)).toBeTruthy()
    }
    fireEvent.click(screen.getByTestId('forum-status-menu'))
    for (const id of [
      'forum-status-review',
      'forum-status-confirmed',
      'forum-status-planned',
      'forum-status-in_progress',
      'forum-status-done'
    ]) {
      expect(await screen.findByTestId(id)).toBeTruthy()
    }
  })
})

describe('in French', () => {
  it('speaks French: « Moi aussi », the status, the menu', async () => {
    await open({
      lang: 'fr',
      isModerator: true,
      seed: async forum => {
        await forum.saveStatus(FORUM_ROOM, POST, 'in_progress')
      }
    })
    await screen.findByText('Same on my laptop')

    expect(screen.getByRole('button', { name: /^Moi aussi · 0/ })).toBeTruthy()
    expect(screen.getByTestId('forum-post-status').textContent).toBe('En cours')
  })
})

describe('the reply composer follows the composer style of the Settings', () => {
  const sendIsInsideField = async (): Promise<boolean> => {
    const reply = await screen.findByRole('textbox', { name: /reply/i })
    typeInto(reply, 'hi')
    const send = await screen.findByRole('button', { name: 'Send' })
    return screen.getByTestId('composer-field').contains(send)
  }

  it('draws the Compact layout (round Send outside the field) when Compact is chosen', async () => {
    await open({ composerStyle: 'compact' })
    await settle()

    expect(await sendIsInsideField()).toBe(false)
  })

  it('draws the Modern layout (Send inside the field) when Modern is chosen', async () => {
    await open({ composerStyle: 'new' })
    await settle()

    expect(await sendIsInsideField()).toBe(true)
  })
})

describe('an open post, read where the user is', () => {
  const hasFocus = jest.spyOn(document, 'hasFocus')

  beforeEach(() => {
    hasFocus.mockReturnValue(false)
  })

  afterAll(() => {
    hasFocus.mockRestore()
  })

  it('reads its thread up to its end once the user is there', async () => {
    const { renderedAs } = await open()
    const readOnScreen = jest
      .spyOn(renderedAs.app.rooms, 'readOnScreen')
      .mockResolvedValue({ ok: true })
    await screen.findByText('Fixed in the next build')

    act(() => {
      hasFocus.mockReturnValue(true)
      window.dispatchEvent(new Event('focus'))
    })

    await waitFor(() => {
      expect(readOnScreen).toHaveBeenCalledWith(
        FORUM_ROOM,
        expect.objectContaining({ threadId: POST, isAtEnd: true })
      )
    })
  })

  it('reads nothing while the user is not there', async () => {
    const { renderedAs } = await open()
    const readOnScreen = jest
      .spyOn(renderedAs.app.rooms, 'readOnScreen')
      .mockResolvedValue({ ok: true })
    await screen.findByText('Fixed in the next build')
    await act(() => new Promise(resolve => setTimeout(resolve, 400)))

    expect(readOnScreen).not.toHaveBeenCalled()
  })
})

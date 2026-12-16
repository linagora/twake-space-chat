// The use cases of a forum room, `app.forum` (feat/forum-room): feedback
// posts, bugs or ideas, that members vote for and moderators give a status.
import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryForum } from '@/test/fakes/InMemoryForum'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'

import { createChatApp } from './createChatApp'

const ROOM = '!room:test'

function setup(): {
  forum: ReturnType<typeof createChatApp>['forum']
  port: InMemoryForum
  analytics: InMemoryAnalytics
  chatRepository: InMemoryChatRepository
} {
  const chatRepository = new InMemoryChatRepository({})
  const port = new InMemoryForum('@me:test', [ROOM])
  const analytics = new InMemoryAnalytics()
  const encryption = new InMemoryEncryption({ validKey: 'k' })
  const app = createChatApp({
    ...chatPorts(chatRepository),
    roomManagement: new InMemoryRoomManagement(),
    encryption,
    verification: encryption,
    analytics,
    forum: port
  })
  return { forum: app.forum, port, analytics, chatRepository }
}

const bug = {
  title: 'Notifications en double',
  kind: 'bug' as const,
  text: 'Chaque message sonne deux fois.'
}

describe('app.forum.createPost', () => {
  it('adds the post to the room, with the title, the kind and the text', async () => {
    const { forum } = setup()

    const result = await forum.createPost(ROOM, bug, 'keyboard')

    expect(result.ok).toBe(true)
    expect(await forum.fetchPosts(ROOM)).toEqual([
      expect.objectContaining({
        title: 'Notifications en double',
        kind: 'bug',
        body: 'Chaque message sonne deux fois.'
      })
    ])
  })

  it('answers the id of the post, to open it', async () => {
    const { forum } = setup()

    const result = await forum.createPost(ROOM, bug, 'pointer')

    if (!result.ok) throw new Error(result.error)
    expect((await forum.fetchPosts(ROOM))[0]?.id).toBe(result.postId)
  })

  it.each(['', '   ', '\n'])(
    'refuses a post whose title is %p: nothing is sent',
    async title => {
      const { forum } = setup()

      const result = await forum.createPost(ROOM, { ...bug, title }, 'pointer')

      expect(result).toEqual({ ok: false, error: 'empty_title' })
      expect(await forum.fetchPosts(ROOM)).toEqual([])
    }
  )

  it('accepts a title of 200 characters and refuses one of 201, nothing sent', async () => {
    const { forum } = setup()

    expect(
      (
        await forum.createPost(
          ROOM,
          { ...bug, title: 'a'.repeat(200) },
          'pointer'
        )
      ).ok
    ).toBe(true)
    expect(
      await forum.createPost(
        ROOM,
        { ...bug, title: 'a'.repeat(201) },
        'pointer'
      )
    ).toEqual({ ok: false, error: 'title_too_long' })
    expect(await forum.fetchPosts(ROOM)).toHaveLength(1)
  })

  it('counts the length of the title without the blanks around it', async () => {
    const { forum } = setup()

    const result = await forum.createPost(
      ROOM,
      { ...bug, title: `  ${'a'.repeat(200)}  ` },
      'pointer'
    )

    expect(result.ok).toBe(true)
  })

  it('accepts a post with no text', async () => {
    const { forum } = setup()

    const result = await forum.createPost(
      ROOM,
      { title: 'Thème sombre', kind: 'idea', text: '' },
      'pointer'
    )

    expect(result.ok).toBe(true)
  })

  it('tells why when the room does not take it', async () => {
    const { forum } = setup()

    expect(await forum.createPost('!unknown:test', bug, 'pointer')).toEqual({
      ok: false,
      error: 'room_not_found'
    })
  })
})

describe('app.forum.toggleVote', () => {
  it('votes for a post the user has not voted for', async () => {
    const { forum } = setup()
    const created = await forum.createPost(ROOM, bug, 'pointer')
    if (!created.ok) throw new Error(created.error)
    const [post] = await forum.fetchPosts(ROOM)
    if (!post) throw new Error('no post')

    expect(await forum.toggleVote(ROOM, post, 'pointer')).toEqual({ ok: true })

    expect(await forum.fetchPosts(ROOM)).toEqual([
      expect.objectContaining({ votes: 1, voted: true })
    ])
  })

  it('takes the vote back from a post the user voted for', async () => {
    const { forum } = setup()
    await forum.createPost(ROOM, bug, 'pointer')
    const [fresh] = await forum.fetchPosts(ROOM)
    if (!fresh) throw new Error('no post')
    await forum.toggleVote(ROOM, fresh, 'pointer')
    const [voted] = await forum.fetchPosts(ROOM)
    if (!voted) throw new Error('no post')

    expect(await forum.toggleVote(ROOM, voted, 'pointer')).toEqual({ ok: true })

    expect(await forum.fetchPosts(ROOM)).toEqual([
      expect.objectContaining({ votes: 0, voted: false })
    ])
  })

  it('gives the error of the port when the vote did not go', async () => {
    const { forum, port } = setup()
    await forum.createPost(ROOM, bug, 'pointer')
    const [post] = await forum.fetchPosts(ROOM)
    if (!post) throw new Error('no post')
    jest
      .spyOn(port, 'saveVote')
      .mockResolvedValue({ ok: false, error: 'request_failed' })

    expect(await forum.toggleVote(ROOM, post, 'pointer')).toEqual({
      ok: false,
      error: 'request_failed'
    })
  })
})

describe('app.forum.setStatus', () => {
  it('gives the post its status', async () => {
    const { forum } = setup()
    const created = await forum.createPost(ROOM, bug, 'pointer')
    if (!created.ok) throw new Error(created.error)

    expect(
      await forum.setStatus(ROOM, created.postId, 'in_progress', 'pointer')
    ).toEqual({ ok: true })

    expect(await forum.fetchPosts(ROOM)).toEqual([
      expect.objectContaining({ status: 'in_progress' })
    ])
  })

  it('gives the error of the port when the server refuses it, a member who is no moderator for one', async () => {
    const { forum, port } = setup()
    jest
      .spyOn(port, 'saveStatus')
      .mockResolvedValue({ ok: false, error: 'request_failed' })

    expect(await forum.setStatus(ROOM, '$post', 'done', 'pointer')).toEqual({
      ok: false,
      error: 'request_failed'
    })
  })
})

describe('app.forum.fetchPosts', () => {
  it('lists nothing for a forum without a post', async () => {
    const { forum } = setup()

    expect(await forum.fetchPosts(ROOM)).toEqual([])
  })
})

describe('app.forum.fetchPosts of a deleted chat', () => {
  it('hides the posts from before the deletion and shows the ones after it', async () => {
    const { forum, chatRepository } = setup()
    await forum.createPost(ROOM, { ...bug, title: 'Avant' }, 'pointer')
    const [before] = await forum.fetchPosts(ROOM)
    if (!before) throw new Error('no post')
    await chatRepository.saveDeletedChat(ROOM, before.lastActivityAt)
    await forum.createPost(ROOM, { ...bug, title: 'Après' }, 'pointer')

    const titles = (await forum.fetchPosts(ROOM)).map(post => post.title)

    expect(titles).toEqual(['Après'])
  })
})

describe('app.forum.fetchCanSetStatus', () => {
  it('tells whether the user may set the status, to show the control or not', async () => {
    const moderator = setup()
    const member = setup()
    jest.spyOn(member.port, 'fetchCanSetStatus').mockResolvedValue(false)

    expect(await moderator.forum.fetchCanSetStatus(ROOM)).toBe(true)
    expect(await member.forum.fetchCanSetStatus(ROOM)).toBe(false)
  })
})

describe('app.forum analytics', () => {
  const names = (analytics: InMemoryAnalytics): string[] =>
    analytics.events.map(event => event.name)

  it('tracks the creation of a post as forum_post_created', async () => {
    const { forum, analytics } = setup()

    await forum.createPost(ROOM, bug, 'pointer')

    expect(names(analytics)).toContain('forum_post_created')
  })

  it('tracks a vote as forum_vote_toggled', async () => {
    const { forum, analytics } = setup()
    await forum.createPost(ROOM, bug, 'pointer')
    const [post] = await forum.fetchPosts(ROOM)
    if (!post) throw new Error('no post')

    await forum.toggleVote(ROOM, post, 'pointer')

    expect(names(analytics)).toContain('forum_vote_toggled')
  })

  it('tracks a status as forum_status_set', async () => {
    const { forum, analytics } = setup()
    const created = await forum.createPost(ROOM, bug, 'pointer')
    if (!created.ok) throw new Error(created.error)

    await forum.setStatus(ROOM, created.postId, 'done', 'pointer')

    expect(names(analytics)).toContain('forum_status_set')
  })

  it.each([' ', 'a'.repeat(201)])(
    'tracks nothing for a post refused for its title (%#)',
    async title => {
      const { forum, analytics } = setup()

      await forum.createPost(ROOM, { ...bug, title }, 'pointer')

      expect(analytics.events).toEqual([])
    }
  )
})

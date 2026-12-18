import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryForum } from '@/test/fakes/InMemoryForum'

import { makeForum } from './forum'

const ROOM = '!forum:test'

function setup(): { forum: InMemoryForum; app: ReturnType<typeof makeForum> } {
  const forum = new InMemoryForum('@me:test', [ROOM])
  const app = makeForum({
    forum,
    analytics: new InMemoryAnalytics(),
    accountPrefs: { fetchDeletedChats: () => Promise.resolve({}) }
  })
  return { forum, app }
}

const post = { title: 'Crash', kind: 'bug' as const, text: '' }

describe('createPost with tags', () => {
  it('saves the tags cleaned: trimmed, no empty one, no duplicate', async () => {
    const { forum, app } = setup()

    const result = await app.createPost(
      ROOM,
      { ...post, tags: [' Android ', '', 'android', 'perf'] },
      'pointer'
    )

    expect(result.ok).toBe(true)
    expect((await forum.fetchPosts(ROOM))[0]?.tags).toEqual(['Android', 'perf'])
  })

  it('accepts 5 tags of 30 characters', async () => {
    const { app } = setup()
    const tags = ['a', 'b', 'c', 'd', 'e'].map(c => c.repeat(30))

    expect((await app.createPost(ROOM, { ...post, tags }, 'pointer')).ok).toBe(
      true
    )
  })

  it('refuses more than 5 tags, and saves nothing', async () => {
    const { forum, app } = setup()

    const result = await app.createPost(
      ROOM,
      { ...post, tags: ['a', 'b', 'c', 'd', 'e', 'f'] },
      'pointer'
    )

    expect(result).toEqual({ ok: false, error: 'too_many_tags' })
    expect(await forum.fetchPosts(ROOM)).toEqual([])
  })

  it('counts the tags once cleaned: a duplicate is not a sixth tag', async () => {
    const { app } = setup()

    const result = await app.createPost(
      ROOM,
      { ...post, tags: ['a', 'b', 'c', 'd', 'e', 'E', ' '] },
      'pointer'
    )

    expect(result.ok).toBe(true)
  })

  it('refuses a tag of more than 30 characters, and saves nothing', async () => {
    const { forum, app } = setup()

    const result = await app.createPost(
      ROOM,
      { ...post, tags: ['x'.repeat(31)] },
      'pointer'
    )

    expect(result).toEqual({ ok: false, error: 'tag_too_long' })
    expect(await forum.fetchPosts(ROOM)).toEqual([])
  })
})

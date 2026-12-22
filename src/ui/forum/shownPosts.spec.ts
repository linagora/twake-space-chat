import { type ForumPost, type ForumStatus } from '@/domain/forum'

import { listForum } from './shownPosts'

function aPost(
  id: string,
  extra: Partial<ForumPost> & { status?: ForumStatus | null } = {}
): ForumPost {
  return {
    id,
    title: id,
    kind: 'bug',
    body: '',
    authorId: '@me:test',
    authorName: 'Me',
    createdAt: 1,
    votes: 0,
    voted: false,
    replyCount: 0,
    lastActivityAt: 1,
    status: null,
    image: null,
    tags: [],
    ...extra
  }
}

const base = { query: '', filter: 'all', sort: 'votes' } as const
const ids = (posts: readonly ForumPost[]): string[] => posts.map(p => p.id)

describe('listForum, hiding the done posts', () => {
  const posts = [
    aPost('shipped', { status: 'done', kind: 'bug', tags: ['perf'] }),
    aPost('shipped-idea', { status: 'done', kind: 'idea' }),
    aPost('planned', { status: 'planned', kind: 'bug', tags: ['perf'] }),
    aPost('working', { status: 'in_progress', kind: 'idea' }),
    aPost('fresh', { status: null, kind: 'bug' })
  ]

  it('keeps every post while the switch is off', () => {
    expect(
      ids(listForum(posts, { ...base, hidesDone: false }).shown)
    ).toHaveLength(5)
  })

  it('drops the done posts and keeps the other statuses and the posts without status', () => {
    const { shown } = listForum(posts, { ...base, hidesDone: true })
    expect(ids(shown).sort()).toEqual(['fresh', 'planned', 'working'])
  })

  it.each([
    ['bug', ['fresh', 'planned']],
    ['idea', ['working']],
    ['open', ['fresh', 'planned', 'working']],
    ['tag:perf', ['planned']]
  ] as const)('combines with the filter %s', (filter, expected) => {
    const { shown } = listForum(posts, { ...base, filter, hidesDone: true })
    expect(ids(shown).sort()).toEqual([...expected])
  })

  it('combines with the sort', () => {
    const voted = [
      aPost('a', { votes: 1 }),
      aPost('b', { votes: 5 }),
      aPost('c', { votes: 9, status: 'done' })
    ]
    expect(ids(listForum(voted, { ...base, hidesDone: true }).shown)).toEqual([
      'b',
      'a'
    ])
  })

  it('still shows the done posts under the filter closed', () => {
    const { shown } = listForum(posts, {
      ...base,
      filter: 'closed',
      hidesDone: true
    })
    expect(ids(shown).sort()).toEqual(['shipped', 'shipped-idea'])
  })

  it('does not take a free tag spelled done for a status', () => {
    const tagged = [aPost('tagged', { tags: ['done'], status: null })]
    expect(ids(listForum(tagged, { ...base, hidesDone: true }).shown)).toEqual([
      'tagged'
    ])
  })

  it('still finds a done post by a search of 3 characters or more, and counts it', () => {
    const found = [
      aPost('Dark mode flickers', { status: 'done' }),
      aPost('Notifications never play a sound')
    ]
    const result = listForum(found, {
      ...base,
      query: 'flickering flickers',
      hidesDone: true
    })
    expect(ids(result.shown)).toEqual(['Dark mode flickers'])
    expect(result.closeCount).toBe(1)
  })

  it('hides the done posts again while the search is shorter than 3 characters', () => {
    const result = listForum(posts, { ...base, query: 'sh', hidesDone: true })
    expect(ids(result.shown)).not.toContain('shipped')
    expect(result.closeCount).toBeNull()
  })

  it('takes a query of exactly 3 characters for a search', () => {
    const result = listForum(posts, { ...base, query: 'abc', hidesDone: true })
    expect(result.closeCount).not.toBeNull()
  })

  it('counts 0 close posts, not none, for a search that finds nothing', () => {
    const result = listForum(posts, {
      ...base,
      query: 'unrelated wording entirely',
      hidesDone: true
    })
    expect(result.shown).toEqual([])
    expect(result.closeCount).toBe(0)
  })
})

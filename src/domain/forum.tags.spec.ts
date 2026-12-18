import { aForumPost } from '@/test/builders'

import {
  buildForumPostContent,
  filterForumPosts,
  forumTagsOf,
  MAX_FORUM_TAG_LENGTH,
  MAX_FORUM_TAGS,
  normalizeForumTags,
  parseForumTags
} from './forum'

const FIELD = 'app.twake.chat.forum_post'

describe('the limits of the tags of a post', () => {
  it('are 5 tags of 30 characters each', () => {
    expect(MAX_FORUM_TAGS).toBe(5)
    expect(MAX_FORUM_TAG_LENGTH).toBe(30)
  })
})

describe('normalizeForumTags', () => {
  it('trims each tag and drops the empty ones', () => {
    expect(normalizeForumTags(['  perf ', '', '   ', 'ui'])).toEqual([
      'perf',
      'ui'
    ])
  })

  it('removes duplicates whatever their case, keeping the first spelling and the order', () => {
    expect(normalizeForumTags(['Android', 'ios', 'android', 'IOS'])).toEqual([
      'Android',
      'ios'
    ])
  })

  it('gives an empty list for no tag', () => {
    expect(normalizeForumTags([])).toEqual([])
  })
})

describe('buildForumPostContent with tags', () => {
  const base = { title: 'Crash', kind: 'bug' as const, text: '' }

  it('carries the tags in the field of the post, beside title and kind, cleaned', () => {
    expect(
      buildForumPostContent({ ...base, tags: [' Android ', 'android', 'perf'] })
    ).toMatchObject({
      [FIELD]: { title: 'Crash', kind: 'bug', tags: ['Android', 'perf'] }
    })
  })

  it('carries a single tag as a list of one', () => {
    expect(buildForumPostContent({ ...base, tags: ['perf'] })[FIELD]).toEqual({
      title: 'Crash',
      kind: 'bug',
      tags: ['perf']
    })
  })

  it('leaves the field as it was when there is no tag', () => {
    expect(buildForumPostContent(base)[FIELD]).toEqual({
      title: 'Crash',
      kind: 'bug'
    })
    expect(buildForumPostContent({ ...base, tags: [' '] })[FIELD]).toEqual({
      title: 'Crash',
      kind: 'bug'
    })
  })
})

describe('parseForumTags', () => {
  it('reads the tags of the field of a root', () => {
    expect(
      parseForumTags({ body: 'x', [FIELD]: { title: 'x', tags: ['a', 'b'] } })
    ).toEqual(['a', 'b'])
  })

  it('gives [] when the root has no tags, or none that is a list', () => {
    expect(parseForumTags({ body: 'x', [FIELD]: { title: 'x' } })).toEqual([])
    expect(parseForumTags({ body: 'x' })).toEqual([])
    expect(parseForumTags({ [FIELD]: { tags: 'perf' } })).toEqual([])
    expect(parseForumTags({ [FIELD]: { tags: { 0: 'perf' } } })).toEqual([])
  })

  it('keeps the strings of a malformed list, and drops what is not a tag', () => {
    expect(
      parseForumTags({ [FIELD]: { tags: ['a', 3, null, ' ', 'A', 'b'] } })
    ).toEqual(['a', 'b'])
  })
})

describe('filterForumPosts by a tag', () => {
  const posts = [
    aForumPost({ id: '$1', tags: ['Android', 'perf'] }),
    aForumPost({ id: '$2', tags: ['ios'] }),
    aForumPost({ id: '$3', tags: [] })
  ]
  const ids = (filter: string): string[] =>
    filterForumPosts(posts, filter as never).map(p => p.id)

  it('keeps the posts carrying the tag, whatever its case', () => {
    expect(ids('tag:android')).toEqual(['$1'])
    expect(ids('tag:IOS')).toEqual(['$2'])
  })

  it('keeps nothing for a tag no post carries', () => {
    expect(ids('tag:unknown')).toEqual([])
  })

  it('does not change the other filters', () => {
    expect(ids('all')).toEqual(['$1', '$2', '$3'])
  })
})

describe('forumTagsOf, the tags the list offers as filters', () => {
  it('lists the tags found in the posts once each, whatever their case, sorted', () => {
    expect(
      forumTagsOf([
        aForumPost({ tags: ['perf', 'Android'] }),
        aForumPost({ tags: ['PERF', 'ios'] }),
        aForumPost({ tags: [] })
      ])
    ).toEqual(['Android', 'ios', 'perf'])
  })

  it('gives [] when no post has a tag', () => {
    expect(forumTagsOf([aForumPost()])).toEqual([])
  })
})

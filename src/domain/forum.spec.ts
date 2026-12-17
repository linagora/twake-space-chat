// The forum room: feedback of the users, each post a bug or an idea that
// people vote for and the team gives a status (feat/forum-room). A post is
// the root of a thread; what other clients show of it is its body.
import { aForumPost } from '@/test/builders'

import {
  buildForumPostContent,
  canSetForumStatus,
  filterForumPosts,
  findSimilarPosts,
  parseForumRoot,
  parseForumStatus,
  sortForumPosts
} from './forum'

const FIELD = 'app.twake.chat.forum_post'

describe('parseForumRoot', () => {
  it('reads the title and the kind of a post from its field, and the text after the title as its body', () => {
    expect(
      parseForumRoot({
        msgtype: 'm.text',
        body: 'Notifications en double\n\nChaque message sonne deux fois.',
        [FIELD]: { title: 'Notifications en double', kind: 'bug' }
      })
    ).toEqual({
      title: 'Notifications en double',
      kind: 'bug',
      body: 'Chaque message sonne deux fois.'
    })
  })

  it('reads an idea', () => {
    expect(
      parseForumRoot({
        msgtype: 'm.text',
        body: 'Thème sombre\n\nQui suit le système.',
        [FIELD]: { title: 'Thème sombre', kind: 'idea' }
      }).kind
    ).toBe('idea')
  })

  it('keeps the lines and paragraphs of the text', () => {
    expect(
      parseForumRoot({
        msgtype: 'm.text',
        body: 'Titre\n\nPremier paragraphe.\nSuite.\n\nSecond paragraphe.',
        [FIELD]: { title: 'Titre', kind: 'idea' }
      }).body
    ).toBe('Premier paragraphe.\nSuite.\n\nSecond paragraphe.')
  })

  it('gives an empty body to a post that is only a title', () => {
    expect(
      parseForumRoot({
        msgtype: 'm.text',
        body: 'Juste un titre',
        [FIELD]: { title: 'Juste un titre', kind: 'bug' }
      })
    ).toEqual({ title: 'Juste un titre', kind: 'bug', body: '' })
  })

  it('has no kind for a kind it does not know, and keeps the title of the field', () => {
    expect(
      parseForumRoot({
        msgtype: 'm.text',
        body: 'Titre\n\nTexte',
        [FIELD]: { title: 'Titre', kind: 'question' }
      })
    ).toEqual({ title: 'Titre', kind: null, body: 'Texte' })
  })

  it('takes a root written by another client as a post: the first line is its title, with no kind', () => {
    expect(
      parseForumRoot({
        msgtype: 'm.text',
        body: 'Où est le thème sombre ?\nIl faut le changer à la main.'
      })
    ).toEqual({
      title: 'Où est le thème sombre ?',
      kind: null,
      body: 'Il faut le changer à la main.'
    })
  })

  it('leaves the blank lines between the title and the text of a plain root out of its body', () => {
    expect(
      parseForumRoot({ msgtype: 'm.text', body: 'Titre\n\n\nTexte' }).body
    ).toBe('Texte')
  })

  it('gives a one-line plain root an empty body', () => {
    expect(parseForumRoot({ msgtype: 'm.text', body: 'Seulement ça' })).toEqual(
      {
        title: 'Seulement ça',
        kind: null,
        body: ''
      }
    )
  })

  it('reads a field that is not an object as no field', () => {
    expect(
      parseForumRoot({
        msgtype: 'm.text',
        body: 'Titre\nTexte',
        [FIELD]: 'bug'
      })
    ).toEqual({ title: 'Titre', kind: null, body: 'Texte' })
  })
})

describe('buildForumPostContent', () => {
  it('writes the body as « Title », a blank line, the text, so that any client reads it, and carries the field', () => {
    expect(
      buildForumPostContent({
        title: 'Notifications en double',
        kind: 'bug',
        text: 'Chaque message sonne deux fois.'
      })
    ).toEqual({
      msgtype: 'm.text',
      body: 'Notifications en double\n\nChaque message sonne deux fois.',
      [FIELD]: { title: 'Notifications en double', kind: 'bug' }
    })
  })

  it('trims the title and the text', () => {
    expect(
      buildForumPostContent({
        title: '  Titre  ',
        kind: 'idea',
        text: '\n Texte \n'
      })
    ).toMatchObject({
      body: 'Titre\n\nTexte',
      [FIELD]: { title: 'Titre', kind: 'idea' }
    })
  })

  it('writes a title alone when there is no text', () => {
    expect(
      buildForumPostContent({ title: 'Titre', kind: 'idea', text: '  ' })
    ).toMatchObject({ body: 'Titre' })
  })

  it('keeps the title on one line: it is the first line of the body', () => {
    const content = buildForumPostContent({
      title: 'Deux\nlignes',
      kind: 'bug',
      text: 'Texte'
    })

    expect(content).toMatchObject({
      body: 'Deux lignes\n\nTexte',
      [FIELD]: { title: 'Deux lignes' }
    })
  })

  it('is read back as the same post', () => {
    const post = {
      title: 'Programmer l’envoi',
      kind: 'idea' as const,
      text: 'Ligne un.\n\nLigne deux.'
    }

    expect(parseForumRoot(buildForumPostContent(post))).toEqual({
      title: post.title,
      kind: post.kind,
      body: post.text
    })
  })
})

describe('parseForumStatus', () => {
  it.each(['review', 'confirmed', 'planned', 'in_progress', 'done'])(
    'knows the status %s',
    status => {
      expect(parseForumStatus(status)).toBe(status)
    }
  )

  it.each(['banana', '', 'DONE', 42, null, undefined, { status: 'done' }])(
    'gives no status to %p',
    value => {
      expect(parseForumStatus(value)).toBeNull()
    }
  )
})

describe('sortForumPosts', () => {
  const posts = [
    aForumPost({ id: '$a', votes: 9, lastActivityAt: 30 }),
    aForumPost({ id: '$b', votes: 41, lastActivityAt: 10 }),
    aForumPost({ id: '$c', votes: 23, lastActivityAt: 20 })
  ]
  const ids = (sorted: readonly { id: string }[]): string[] =>
    sorted.map(post => post.id)

  it('puts the most voted first', () => {
    expect(ids(sortForumPosts(posts, 'votes'))).toEqual(['$b', '$c', '$a'])
  })

  it('puts the one with the latest activity first', () => {
    expect(ids(sortForumPosts(posts, 'recent'))).toEqual(['$a', '$c', '$b'])
  })

  it('puts the most recently active first among posts with as many votes', () => {
    const tied = [
      aForumPost({ id: '$old', votes: 5, lastActivityAt: 1 }),
      aForumPost({ id: '$new', votes: 5, lastActivityAt: 9 })
    ]

    expect(ids(sortForumPosts(tied, 'votes'))).toEqual(['$new', '$old'])
  })

  it('falls back on the id, in order, when votes and activity tie, for both sorts', () => {
    const tied = [
      aForumPost({ id: '$b', votes: 5, lastActivityAt: 4 }),
      aForumPost({ id: '$a', votes: 5, lastActivityAt: 4 })
    ]

    expect(ids(sortForumPosts(tied, 'votes'))).toEqual(['$a', '$b'])
    expect(ids(sortForumPosts(tied, 'recent'))).toEqual(['$a', '$b'])
  })

  it('leaves the list it is given as it was', () => {
    sortForumPosts(posts, 'votes')

    expect(ids(posts)).toEqual(['$a', '$b', '$c'])
  })
})

describe('filterForumPosts', () => {
  const posts = [
    aForumPost({ id: '$bug', kind: 'bug', status: 'confirmed' }),
    aForumPost({ id: '$idea', kind: 'idea', status: 'planned' }),
    aForumPost({ id: '$done', kind: 'bug', status: 'done' }),
    aForumPost({ id: '$new', kind: 'idea', status: null }),
    aForumPost({ id: '$plain', kind: null, status: null })
  ]
  const ids = (filtered: readonly { id: string }[]): string[] =>
    filtered.map(post => post.id)

  it('keeps every post for « all », kindless ones too', () => {
    expect(ids(filterForumPosts(posts, 'all'))).toEqual([
      '$bug',
      '$idea',
      '$done',
      '$new',
      '$plain'
    ])
  })

  it('keeps the bugs', () => {
    expect(ids(filterForumPosts(posts, 'bug'))).toEqual(['$bug', '$done'])
  })

  it('keeps the ideas', () => {
    expect(ids(filterForumPosts(posts, 'idea'))).toEqual(['$idea', '$new'])
  })

  it('keeps the open posts: everything not done, with or without a status', () => {
    expect(ids(filterForumPosts(posts, 'open'))).toEqual([
      '$bug',
      '$idea',
      '$new',
      '$plain'
    ])
  })

  it('keeps the closed posts: the ones with the status done, and only them', () => {
    expect(ids(filterForumPosts(posts, 'closed'))).toEqual(['$done'])
  })
})

describe('findSimilarPosts, the search for a duplicate', () => {
  const dark = aForumPost({
    id: '$dark',
    title: 'Thème sombre qui suit le système',
    body: 'Passer en sombre le soir, comme le reste de mon ordinateur.'
  })
  const pdf = aForumPost({
    id: '$pdf',
    title: 'L’aperçu des PDF reste blanc dans Safari',
    body: 'La visionneuse s’ouvre mais la page reste blanche.'
  })
  const notifications = aForumPost({
    id: '$notif',
    title: 'Notifications reçues en double',
    body: 'Chaque message sonne deux fois sur le téléphone.'
  })
  const posts = [dark, pdf, notifications]
  const ids = (found: readonly { id: string }[]): string[] =>
    found.map(post => post.id)

  it.each(['', '   '])('keeps every post when the query is %p', query => {
    expect(ids(findSimilarPosts(posts, query))).toEqual([
      '$dark',
      '$pdf',
      '$notif'
    ])
  })

  it('finds a post by a word of its title', () => {
    expect(ids(findSimilarPosts(posts, 'notifications'))).toEqual(['$notif'])
  })

  it('finds a post by a word of its text', () => {
    expect(ids(findSimilarPosts(posts, 'visionneuse'))).toEqual(['$pdf'])
  })

  it('matches on the first five letters of a word: « notifier » finds « notifications »', () => {
    expect(ids(findSimilarPosts(posts, 'notifier'))).toEqual(['$notif'])
  })

  it('ignores case and accents', () => {
    expect(ids(findSimilarPosts(posts, 'THEME'))).toEqual(['$dark'])
    expect(ids(findSimilarPosts(posts, 'téléphone'))).toEqual(['$notif'])
  })

  it('asks for two words of the query when it has several: one is not enough', () => {
    expect(ids(findSimilarPosts(posts, 'notifications safari'))).toEqual([])
    expect(ids(findSimilarPosts(posts, 'notifications téléphone'))).toEqual([
      '$notif'
    ])
  })

  it('leaves the small words of the query out of the count', () => {
    // « le » is in almost every text: it must not make « thème » enough
    expect(ids(findSimilarPosts(posts, 'le thème sombre'))).toEqual(['$dark'])
    expect(ids(findSimilarPosts(posts, 'le thème'))).toEqual([])
  })

  it('compares the first letters of a word, from its first: « motifs » is not « notifications »', () => {
    expect(ids(findSimilarPosts(posts, 'motifs'))).toEqual([])
  })

  it('counts only the words of five letters or more: a word of three does not make a second match (decision 5)', () => {
    const found = findSimilarPosts(
      [
        aForumPost({
          id: '$les',
          title: 'Notifications muettes',
          body: 'dans les salons'
        })
      ],
      'les notifications'
    )

    expect(found).toEqual([])
  })

  it('finds nothing when no post is close', () => {
    expect(findSimilarPosts(posts, 'calendrier')).toEqual([])
  })

  it('keeps the order it was given', () => {
    const found = findSimilarPosts(
      [
        aForumPost({ id: '$1', title: 'Notifications muettes' }),
        aForumPost({ id: '$2', title: 'Notifications doublées' })
      ],
      'notifications'
    )

    expect(ids(found)).toEqual(['$1', '$2'])
  })
})

describe('canSetForumStatus', () => {
  const STATUS = 'app.twake.chat.forum_status'
  const levels = {
    users: { '@mod:t': 50, '@admin:t': 100 },
    users_default: 0,
    state_default: 50,
    events: { [STATUS]: 50 }
  }

  it('lets a moderator, and an admin, set the status', () => {
    expect(canSetForumStatus(levels, '@mod:t')).toBe(true)
    expect(canSetForumStatus(levels, '@admin:t')).toBe(true)
  })

  it('keeps it from a member below the level of the state event', () => {
    expect(canSetForumStatus(levels, '@member:t')).toBe(false)
  })

  it('takes the level of the state event over state_default', () => {
    const open = { ...levels, state_default: 100, events: { [STATUS]: 0 } }

    expect(canSetForumStatus(open, '@member:t')).toBe(true)
  })

  it('falls back on state_default when the event has no level of its own', () => {
    const levelsWithout = { users: { '@mod:t': 50 }, state_default: 75 }

    expect(canSetForumStatus(levelsWithout, '@mod:t')).toBe(false)
    expect(
      canSetForumStatus(
        { users: { '@mod:t': 75 }, state_default: 75 },
        '@mod:t'
      )
    ).toBe(true)
  })

  it('uses users_default for a user the room does not list', () => {
    expect(
      canSetForumStatus(
        { users_default: 50, events: { [STATUS]: 50 } },
        '@anyone:t'
      )
    ).toBe(true)
  })

  it('gives a member nobody listed the level 0 when the room has no users_default', () => {
    expect(canSetForumStatus({ events: { [STATUS]: 1 } }, '@anyone:t')).toBe(
      false
    )
    expect(canSetForumStatus({ events: { [STATUS]: 0 } }, '@anyone:t')).toBe(
      true
    )
  })

  it('reads a room without power levels as the Matrix defaults: a member cannot', () => {
    expect(canSetForumStatus({}, '@member:t')).toBe(false)
  })
})

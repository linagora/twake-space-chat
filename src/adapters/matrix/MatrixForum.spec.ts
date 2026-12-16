// The forum room (feat/forum-room). A post is a message of the main timeline
// of the room (every message of a forum is one), whether or not anyone replied
// yet: a root with no reply is no thread for Matrix, so the posts are not the
// list of the threads. A vote is an `m.reaction` « 👍 » on the root; the
// server holds the reactions of a root older than the history the client has,
// so they are read from `/relations`.
import {
  createClient,
  EventTimeline,
  EventType,
  MatrixEvent,
  Method,
  Room,
  type MatrixClient
} from 'matrix-js-sdk'

import { MatrixForum } from './MatrixForum'

const ME = '@me:twake.app'
const BOB = '@bob:twake.app'
const CLEMENT = '@clement:twake.app'
const ROOM_ID = '!forum:twake.app'
const FIELD = 'app.twake.chat.forum_post'
const STATUS = 'app.twake.chat.forum_status'

const message = (
  eventId: string,
  sender: string,
  content: Record<string, unknown>,
  ts: number,
  threadRootId?: string
): MatrixEvent =>
  new MatrixEvent({
    event_id: eventId,
    room_id: ROOM_ID,
    sender,
    type: EventType.RoomMessage,
    origin_server_ts: ts,
    content: {
      msgtype: 'm.text',
      ...content,
      ...(threadRootId && {
        'm.relates_to': { rel_type: 'm.thread', event_id: threadRootId }
      })
    }
  })

const post = (
  eventId: string,
  sender: string,
  title: string,
  kind: 'bug' | 'idea',
  text: string,
  ts: number
): MatrixEvent =>
  message(
    eventId,
    sender,
    { body: `${title}\n\n${text}`, [FIELD]: { title, kind } },
    ts
  )

const reaction = (
  eventId: string,
  sender: string,
  rootId: string,
  key = '👍'
): MatrixEvent =>
  new MatrixEvent({
    event_id: eventId,
    room_id: ROOM_ID,
    sender,
    type: EventType.Reaction,
    origin_server_ts: 5,
    content: {
      'm.relates_to': { rel_type: 'm.annotation', event_id: rootId, key }
    }
  })

interface World {
  forum: MatrixForum
  room: Room
  client: MatrixClient
  /** The bodies the server received, with the path they went to. */
  sent: { method: string; path: string; body: Record<string, unknown> }[]
}

/**
 * A forum room of the user, ready to send. `reactions`: what the server
 * answers for each root (by the id of the root).
 */
async function world(
  options: {
    posts?: readonly MatrixEvent[]
    replies?: Record<string, readonly MatrixEvent[]>
    reactions?: Record<string, readonly MatrixEvent[]>
    state?: { stateKey: string; content: object }[]
    failState?: boolean
    powerLevels?: Record<string, unknown>
    /** What the server says of a thread; else what its loaded replies say. */
    summaries?: Record<string, { length: number; latestReplyTs: number }>
  } = {}
): Promise<World> {
  const client = createClient({
    baseUrl: 'http://localhost',
    userId: ME,
    accessToken: 'syt_token'
  })
  Object.assign(client, { clientOpts: { threadSupport: true } })
  const room = new Room(ROOM_ID, client, ME)
  room
    .getLiveTimeline()
    .getState(EventTimeline.FORWARDS)
    ?.setStateEvents([
      new MatrixEvent({
        type: EventType.RoomCreate,
        state_key: '',
        sender: ME,
        event_id: '$create',
        room_id: ROOM_ID,
        content: { type: 'app.twake.chat.forum' }
      }),
      ...(options.powerLevels
        ? [
            new MatrixEvent({
              type: EventType.RoomPowerLevels,
              state_key: '',
              sender: CLEMENT,
              event_id: '$levels',
              room_id: ROOM_ID,
              content: options.powerLevels
            })
          ]
        : []),
      ...(options.state ?? []).map(
        ({ stateKey, content }, index) =>
          new MatrixEvent({
            type: STATUS,
            state_key: stateKey,
            sender: CLEMENT,
            event_id: `$status${String(index)}`,
            room_id: ROOM_ID,
            content
          })
      )
    ])
  await room.addLiveEvents([...(options.posts ?? [])], { addToState: false })
  for (const [rootId, replies] of Object.entries(options.replies ?? {})) {
    const root = (options.posts ?? []).find(event => event.getId() === rootId)
    if (!root) throw new Error(`no root ${rootId}`)
    room.createThread(rootId, root, [], false)
    const thread = room.getThread(rootId)
    thread?.addEvents([...replies], false)
    const summary = options.summaries?.[rootId]
    const latest = replies.at(-1)
    if (thread) {
      jest
        .spyOn(thread, 'length', 'get')
        .mockReturnValue(summary?.length ?? replies.length)
      jest
        .spyOn(thread, 'replyToEvent', 'get')
        .mockReturnValue(
          summary
            ? message(
                '$latest',
                BOB,
                { body: 'dernier' },
                summary.latestReplyTs,
                rootId
              )
            : (latest ?? null)
        )
    }
  }
  client.store.storeRoom(room)
  const sent: World['sent'] = []
  jest
    .spyOn(client.http, 'authedRequest')
    .mockImplementation((method, path, _query, body) => {
      if (options.failState && path.includes('/state/')) {
        return Promise.reject(new Error('M_FORBIDDEN'))
      }
      if (method === Method.Put) {
        sent.push({
          method,
          path: decodeURIComponent(path),
          body: (body ?? {}) as Record<string, unknown>
        })
      }
      return Promise.resolve({ event_id: '$sent' } as never)
    })
  jest.spyOn(client, 'relations').mockImplementation((_roomId, eventId) =>
    Promise.resolve({
      events: [...(options.reactions?.[eventId] ?? [])]
    })
  )
  return { forum: new MatrixForum(client), room, client, sent }
}

afterEach(() => {
  jest.restoreAllMocks()
})

describe('MatrixForum.fetchPosts', () => {
  it('lists a post with its title, kind, text, author, votes, replies, activity and status', async () => {
    const { forum } = await world({
      posts: [
        post(
          '$root',
          CLEMENT,
          'Notifications en double',
          'bug',
          'Chaque message sonne deux fois.',
          10
        )
      ],
      replies: {
        $root: [
          message('$r1', BOB, { body: 'Pareil ici' }, 20, '$root'),
          message('$r2', ME, { body: 'Reproduit' }, 30, '$root')
        ]
      },
      reactions: {
        $root: [
          reaction('$v1', BOB, '$root'),
          reaction('$v2', CLEMENT, '$root')
        ]
      },
      state: [{ stateKey: '$root', content: { status: 'confirmed' } }]
    })

    expect(await forum.fetchPosts(ROOM_ID)).toEqual([
      expect.objectContaining({
        id: '$root',
        title: 'Notifications en double',
        kind: 'bug',
        body: 'Chaque message sonne deux fois.',
        authorId: CLEMENT,
        createdAt: 10,
        votes: 2,
        voted: false,
        replyCount: 2,
        lastActivityAt: 30,
        status: 'confirmed'
      })
    ])
  })

  it('lists a post nobody replied to: its activity is its own date, it has no status', async () => {
    const { forum } = await world({
      posts: [post('$fresh', BOB, 'Thème sombre', 'idea', 'Svp', 10)]
    })

    expect(await forum.fetchPosts(ROOM_ID)).toEqual([
      expect.objectContaining({
        id: '$fresh',
        kind: 'idea',
        replyCount: 0,
        lastActivityAt: 10,
        votes: 0,
        voted: false,
        status: null
      })
    ])
  })

  it('lists a message written by another client as a post, titled by its first line', async () => {
    const { forum } = await world({
      posts: [
        message('$plain', BOB, { body: 'Où est le mode sombre ?\nMerci' }, 5)
      ]
    })

    expect(await forum.fetchPosts(ROOM_ID)).toEqual([
      expect.objectContaining({
        id: '$plain',
        title: 'Où est le mode sombre ?',
        kind: null,
        body: 'Merci'
      })
    ])
  })

  it('lists the posts of the room, not the replies of their threads', async () => {
    const { forum } = await world({
      posts: [
        post('$a', BOB, 'Un', 'bug', '', 1),
        post('$b', BOB, 'Deux', 'idea', '', 2)
      ],
      replies: { $a: [message('$r', ME, { body: 'réponse' }, 3, '$a')] }
    })

    const posts = await forum.fetchPosts(ROOM_ID)

    expect(posts.map(p => p.id).sort()).toEqual(['$a', '$b'])
  })

  it('counts one vote for each person who reacted with 👍, however many times', async () => {
    const { forum } = await world({
      posts: [post('$root', BOB, 'T', 'bug', '', 1)],
      reactions: {
        $root: [
          reaction('$v1', BOB, '$root'),
          reaction('$v2', BOB, '$root'),
          reaction('$v3', CLEMENT, '$root')
        ]
      }
    })

    expect((await forum.fetchPosts(ROOM_ID))[0]?.votes).toBe(2)
  })

  it('counts no other reaction as a vote', async () => {
    const { forum } = await world({
      posts: [post('$root', BOB, 'T', 'bug', '', 1)],
      reactions: {
        $root: [
          reaction('$h', BOB, '$root', '❤️'),
          reaction('$t', CLEMENT, '$root', '👎')
        ]
      }
    })

    expect(await forum.fetchPosts(ROOM_ID)).toEqual([
      expect.objectContaining({ votes: 0, voted: false })
    ])
  })

  it('knows the user voted when their own 👍 is among them', async () => {
    const { forum } = await world({
      posts: [post('$root', BOB, 'T', 'bug', '', 1)],
      reactions: { $root: [reaction('$mine', ME, '$root')] }
    })

    expect(await forum.fetchPosts(ROOM_ID)).toEqual([
      expect.objectContaining({ votes: 1, voted: true })
    ])
  })

  it('reads the votes of each post apart', async () => {
    const { forum } = await world({
      posts: [
        post('$a', BOB, 'A', 'bug', '', 1),
        post('$b', BOB, 'B', 'bug', '', 2)
      ],
      reactions: { $a: [reaction('$v', CLEMENT, '$a')] }
    })

    const byId = new Map(
      (await forum.fetchPosts(ROOM_ID)).map(p => [p.id, p.votes])
    )

    expect(byId.get('$a')).toBe(1)
    expect(byId.get('$b')).toBe(0)
  })

  it('gives each post its own status, and none for a status it does not know', async () => {
    const { forum } = await world({
      posts: [
        post('$a', BOB, 'A', 'bug', '', 1),
        post('$b', BOB, 'B', 'bug', '', 2),
        post('$c', BOB, 'C', 'bug', '', 3)
      ],
      state: [
        { stateKey: '$a', content: { status: 'in_progress' } },
        { stateKey: '$b', content: { status: 'banana' } }
      ]
    })

    const status = new Map(
      (await forum.fetchPosts(ROOM_ID)).map(p => [p.id, p.status])
    )

    expect(status.get('$a')).toBe('in_progress')
    expect(status.get('$b')).toBeNull()
    expect(status.get('$c')).toBeNull()
  })

  it('counts the notice of a status change as a reply, and dates the activity by it', async () => {
    const { forum } = await world({
      posts: [post('$root', BOB, 'T', 'bug', '', 1)],
      replies: {
        $root: [
          message('$r', CLEMENT, { body: 'merci' }, 20, '$root'),
          message(
            '$n',
            CLEMENT,
            {
              msgtype: 'm.notice',
              body: 'Status: planned',
              [STATUS]: { status: 'planned' }
            },
            30,
            '$root'
          )
        ]
      }
    })

    expect((await forum.fetchPosts(ROOM_ID))[0]).toMatchObject({
      replyCount: 2,
      lastActivityAt: 30
    })
  })

  it('takes the reply count and the latest activity from the summary of the thread when no reply is loaded', async () => {
    // As in the app: sliding sync gives the server summary of a thread, not
    // its replies, until the thread is opened
    const { forum } = await world({
      posts: [post('$root', BOB, 'T', 'bug', '', 1)],
      replies: { $root: [] },
      summaries: { $root: { length: 12, latestReplyTs: 500 } }
    })

    expect((await forum.fetchPosts(ROOM_ID))[0]).toMatchObject({
      replyCount: 12,
      lastActivityAt: 500
    })
  })

  it('dates a post by itself and counts no reply when its thread has none, loaded or announced', async () => {
    const { forum } = await world({
      posts: [post('$root', BOB, 'T', 'bug', '', 7)],
      replies: { $root: [] }
    })

    expect((await forum.fetchPosts(ROOM_ID))[0]).toMatchObject({
      replyCount: 0,
      lastActivityAt: 7
    })
  })

  it('gives each post the summary of its own thread', async () => {
    const { forum } = await world({
      posts: [
        post('$a', BOB, 'A', 'bug', '', 1),
        post('$b', BOB, 'B', 'bug', '', 2)
      ],
      replies: { $a: [], $b: [] },
      summaries: {
        $a: { length: 3, latestReplyTs: 40 },
        $b: { length: 7, latestReplyTs: 90 }
      }
    })

    const posts = new Map((await forum.fetchPosts(ROOM_ID)).map(p => [p.id, p]))

    expect(posts.get('$a')).toMatchObject({ replyCount: 3, lastActivityAt: 40 })
    expect(posts.get('$b')).toMatchObject({ replyCount: 7, lastActivityAt: 90 })
  })

  it('does not list a deleted message as a post', async () => {
    const gone = post('$gone', BOB, 'Supprimé', 'bug', '', 1)
    const kept = post('$kept', BOB, 'Gardé', 'bug', '', 2)
    const { forum, room } = await world({ posts: [gone, kept] })
    gone.makeRedacted(
      new MatrixEvent({
        type: EventType.RoomRedaction,
        event_id: '$redaction',
        room_id: ROOM_ID,
        sender: BOB,
        redacts: '$gone',
        content: {}
      }),
      room
    )

    expect((await forum.fetchPosts(ROOM_ID)).map(p => p.id)).toEqual(['$kept'])
  })

  it('does not list the edit of a post as a post', async () => {
    const edit = message(
      '$edit',
      BOB,
      {
        body: '* Titre corrigé',
        'm.new_content': { msgtype: 'm.text', body: 'Titre corrigé' },
        'm.relates_to': { rel_type: 'm.replace', event_id: '$root' }
      },
      5
    )
    const { forum } = await world({
      posts: [post('$root', BOB, 'Titre', 'bug', '', 1), edit]
    })

    expect((await forum.fetchPosts(ROOM_ID)).map(p => p.id)).toEqual(['$root'])
  })

  it('lists nothing for a room it does not hold', async () => {
    const { forum } = await world()

    expect(await forum.fetchPosts('!elsewhere:twake.app')).toEqual([])
  })
})

describe('MatrixForum.saveVote', () => {
  it('votes with one 👍 reaction on the root', async () => {
    const { forum, sent } = await world({
      posts: [post('$root', BOB, 'T', 'bug', '', 1)]
    })

    expect(await forum.saveVote(ROOM_ID, '$root', true)).toEqual({ ok: true })

    const reactions = sent.filter(s => s.path.includes('/send/m.reaction'))
    expect(reactions).toHaveLength(1)
    expect(reactions[0]?.body['m.relates_to']).toEqual({
      rel_type: 'm.annotation',
      event_id: '$root',
      key: '👍'
    })
  })

  it('sends nothing when the user already voted: voting twice is one reaction', async () => {
    const { forum, sent } = await world({
      posts: [post('$root', BOB, 'T', 'bug', '', 1)],
      reactions: { $root: [reaction('$mine', ME, '$root')] }
    })

    expect(await forum.saveVote(ROOM_ID, '$root', true)).toEqual({ ok: true })
    expect(sent).toEqual([])
  })

  it('takes its vote back by deleting the reaction of the user, and only theirs', async () => {
    const { forum, sent } = await world({
      posts: [post('$root', BOB, 'T', 'bug', '', 1)],
      reactions: {
        $root: [
          reaction('$bobs', BOB, '$root'),
          reaction('$mine', ME, '$root'),
          reaction('$heart', ME, '$root', '❤️')
        ]
      }
    })

    expect(await forum.saveVote(ROOM_ID, '$root', false)).toEqual({ ok: true })

    const redactions = sent.filter(s => s.path.includes('/redact/'))
    expect(redactions).toHaveLength(1)
    expect(redactions[0]?.path).toContain('/redact/$mine/')
  })

  it('has nothing to delete when the user did not vote', async () => {
    const { forum, sent } = await world({
      posts: [post('$root', BOB, 'T', 'bug', '', 1)],
      reactions: { $root: [reaction('$bobs', BOB, '$root')] }
    })

    expect(await forum.saveVote(ROOM_ID, '$root', false)).toEqual({ ok: true })
    expect(sent).toEqual([])
  })

  it('says the room is unknown', async () => {
    const { forum } = await world()

    expect(await forum.saveVote('!elsewhere:twake.app', '$root', true)).toEqual(
      {
        ok: false,
        error: 'room_not_found'
      }
    )
  })
})

describe('MatrixForum.saveStatus', () => {
  it('sets the state of the post, keyed by its root', async () => {
    const { forum, sent } = await world({
      posts: [post('$root', BOB, 'T', 'bug', '', 1)]
    })

    expect(await forum.saveStatus(ROOM_ID, '$root', 'planned')).toEqual({
      ok: true
    })

    const state = sent.filter(s => s.path.includes('/state/'))
    expect(state).toHaveLength(1)
    expect(state[0]?.path).toContain(`/state/${STATUS}/$root`)
    expect(state[0]?.body).toEqual({ status: 'planned' })
  })

  it('tells the thread with a notice that carries the status, so that its followers are notified', async () => {
    const { forum, sent } = await world({
      posts: [post('$root', BOB, 'T', 'bug', '', 1)]
    })

    await forum.saveStatus(ROOM_ID, '$root', 'done')

    const notices = sent.filter(s => s.path.includes('/send/m.room.message'))
    expect(notices).toHaveLength(1)
    expect(String(notices[0]?.body.body)).toMatch(/\S/)
    expect(notices[0]?.body).toMatchObject({
      msgtype: 'm.notice',
      [STATUS]: { status: 'done' },
      'm.relates_to': { rel_type: 'm.thread', event_id: '$root' }
    })
  })

  it('sends no notice when the state was refused: the status did not change', async () => {
    const { forum, sent } = await world({
      posts: [post('$root', BOB, 'T', 'bug', '', 1)],
      failState: true
    })

    expect(await forum.saveStatus(ROOM_ID, '$root', 'done')).toEqual({
      ok: false,
      error: 'request_failed'
    })
    expect(sent).toEqual([])
  })

  it('says the room is unknown', async () => {
    const { forum } = await world()

    expect(
      await forum.saveStatus('!elsewhere:twake.app', '$root', 'done')
    ).toEqual({ ok: false, error: 'room_not_found' })
  })
})

describe('MatrixForum.savePost', () => {
  it('sends the post as a message of the room, with its field, and answers its id', async () => {
    const { forum, sent } = await world()

    const result = await forum.savePost(ROOM_ID, {
      title: 'Notifications en double',
      kind: 'bug',
      text: 'Deux fois.'
    })

    expect(result).toEqual({ ok: true, postId: '$sent' })
    const [message] = sent.filter(s => s.path.includes('/send/m.room.message'))
    expect(message?.body).toMatchObject({
      msgtype: 'm.text',
      body: 'Notifications en double\n\nDeux fois.',
      [FIELD]: { title: 'Notifications en double', kind: 'bug' }
    })
    expect(message?.body['m.relates_to']).toBeUndefined()
  })

  it('says the room is unknown', async () => {
    const { forum, sent } = await world()

    expect(
      await forum.savePost('!elsewhere:twake.app', {
        title: 'T',
        kind: 'idea',
        text: ''
      })
    ).toEqual({ ok: false, error: 'room_not_found' })
    expect(sent).toEqual([])
  })
})

describe('MatrixForum.fetchCanSetStatus', () => {
  const levels = {
    users: { [CLEMENT]: 100, [ME]: 50 },
    users_default: 0,
    state_default: 50,
    events: { [STATUS]: 50 }
  }

  it('says a moderator may set the status', async () => {
    const { forum } = await world({ powerLevels: levels })

    expect(await forum.fetchCanSetStatus(ROOM_ID)).toBe(true)
  })

  it('says a plain member may not', async () => {
    const { forum } = await world({
      powerLevels: { ...levels, users: { [CLEMENT]: 100 } }
    })

    expect(await forum.fetchCanSetStatus(ROOM_ID)).toBe(false)
  })

  it('follows the level the room gives the status itself', async () => {
    const { forum } = await world({
      powerLevels: {
        ...levels,
        users: { [CLEMENT]: 100 },
        events: { [STATUS]: 0 }
      }
    })

    expect(await forum.fetchCanSetStatus(ROOM_ID)).toBe(true)
  })

  it('says no for a room whose power levels it has not received', async () => {
    const { forum } = await world()

    expect(await forum.fetchCanSetStatus(ROOM_ID)).toBe(false)
  })

  it('says no for a room it does not hold', async () => {
    const { forum } = await world({ powerLevels: levels })

    expect(await forum.fetchCanSetStatus('!elsewhere:twake.app')).toBe(false)
  })
})

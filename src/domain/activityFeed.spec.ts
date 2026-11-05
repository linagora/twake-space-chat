import { aMessage } from '@/test/builders'

import { buildActivity } from './activity'
import { buildFeed, filterFeed, groupByDay, searchFeed } from './activityFeed'
import { type Message } from './message'

const message = (id: string, sentAt: number): Message =>
  aMessage({ id, sentAt, senderName: 'Noé', text: 'hi' })

const mention = (
  id: string,
  sentAt: number
): { roomId: string; roomName: string; message: Message } => ({
  roomId: '!a',
  roomName: 'A',
  message: message(id, sentAt)
})

describe('activity feed', () => {
  const activity = buildActivity(
    [mention('$m', 2000)],
    [],
    [
      {
        roomId: '!a',
        roomName: 'A',
        key: '👍',
        senderName: 'Eve',
        reactedAt: 3000,
        message: message('$r', 1000)
      }
    ]
  )
  const items = buildFeed(
    activity,
    [{ roomId: '!b', roomName: 'B', unreadCount: 2, lastMessage: null }],
    []
  )

  it('merges the kinds, newest first', () => {
    expect(items.map(item => item.kind)).toEqual([
      'reaction',
      'mention',
      'unread'
    ])
  })

  it('filters by chip', () => {
    expect(filterFeed(items, 'mentions').map(item => item.kind)).toEqual([
      'mention'
    ])
    expect(filterFeed(items, 'unread')).toHaveLength(1)
    expect(filterFeed(items, 'saved')).toHaveLength(0)
  })

  it('searches the author, the room and the quote, without accents', () => {
    expect(searchFeed(items, 'noe').map(item => item.kind)).toEqual(['mention'])
    expect(searchFeed(items, 'HI').map(item => item.kind)).toEqual([
      'reaction',
      'mention'
    ])
    expect(searchFeed(items, 'eve A').map(item => item.kind)).toEqual([
      'reaction'
    ])
    expect(searchFeed(items, '  ')).toHaveLength(3)
    expect(searchFeed(items, 'zzz')).toHaveLength(0)
  })

  it('groups by day', () => {
    const now = new Date(2026, 9, 14, 12).getTime()
    const at = (day: number): number => new Date(2026, 9, day, 9).getTime()
    const feed = buildFeed(
      buildActivity(
        [mention('$1', at(14)), mention('$2', at(13)), mention('$3', at(1))],
        []
      ),
      [],
      []
    )
    expect(groupByDay(feed, now).map(entry => entry.day)).toEqual([
      'today',
      'yesterday',
      new Date(2026, 9, 1).getTime()
    ])
  })

  it('lists a missed call under All, opening its ring', () => {
    const missed = {
      roomId: '!c',
      roomName: 'C',
      eventId: '$ring',
      callerId: '@eve:x',
      callerName: 'Eve',
      callerAvatarUrl: null,
      calledAt: 5000,
      canCallBack: true
    }
    const feed = buildFeed(buildActivity([], [], [], [missed]), [], [])
    expect(feed[0]).toMatchObject({
      kind: 'missed_call',
      roomId: '!c',
      actorName: 'Eve',
      at: 5000,
      canCallBack: true,
      target: { event: '$ring' }
    })
    expect(filterFeed(feed, 'all')).toHaveLength(1)
    expect(filterFeed(feed, 'mentions')).toHaveLength(0)
  })
})

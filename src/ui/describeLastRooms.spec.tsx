import { type ReactElement } from 'react'

import { Collapse, List } from '@linagora/twake-mui'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { aRoom } from '@/test/builders'

import { RoomListRow } from './RoomListRow'
import { describeLastRooms } from './describeLastRooms'

const t = (key: string): string => key
const row = (id: string, depth = 0, roomCount?: number): ReactElement => {
  const entry: RoomListEntry = {
    room: aRoom({ id, name: `Room ${id}`, isSpace: roomCount !== undefined }),
    unread: { unreadCount: 3, mentionCount: 1 },
    lastActivityAt: 1,
    lastMessage: {
      kind: 'text',
      text: 'a secret',
      senderName: 'Bob',
      isOwn: false,
      sentAt: 1,
      tick: null
    },
    notificationLevel: 'all'
  }
  return (
    <RoomListRow
      key={id}
      entry={entry}
      depth={depth}
      roomCount={roomCount}
      isDense={false}
      query=""
      time={undefined}
      clock="24h"
      isSelected={false}
      actions={{} as never}
    />
  )
}
const space = (id: string, isOpen: boolean): ReactElement[] => [
  row(id, 0, 1),
  <Collapse key={`under:${id}`} in={isOpen}>
    <List>{row(`${id}-child`, 1)}</List>
  </Collapse>
]
const ids = (sections: ReturnType<typeof describeLastRooms>): string[][] =>
  sections.map(section => section.rooms.map(room => room.id))

describe('describeLastRooms', () => {
  it('follows the rows drawn: the open spaces, not the folded ones', () => {
    const sections = describeLastRooms(
      [{ rows: [...space('open', true), ...space('folded', false)] }],
      t
    )
    expect(ids(sections)).toEqual([['open', 'open-child', 'folded']])
    expect(sections[0]?.rooms[1]).toMatchObject({ depth: 1, isHash: true })
    expect(sections[0]?.rooms[0]).toMatchObject({ roomCount: 1 })
  })

  it('keeps the title of a folded section, and the first rows of a capped one', () => {
    const rows = Array.from({ length: 9 }, (_, index) => row(String(index)))
    const sections = describeLastRooms(
      [
        { title: 'Folded', rows, isOpen: false, isCapped: true },
        { title: 'Capped', rows, isOpen: true, isCapped: true },
        { title: 'Selected seventh', rows, isCapped: true, keepRows: 7 },
        { title: 'Empty', rows: [] }
      ],
      t
    )
    expect(sections.map(({ title, hasMore }) => [title, hasMore])).toEqual([
      ['Folded', undefined],
      ['Capped', true],
      ['Selected seventh', true]
    ])
    expect(sections.map(({ rooms }) => rooms.length)).toEqual([0, 5, 7])
  })

  it('holds no count nor word of a message', () => {
    const kept = JSON.stringify(describeLastRooms([{ rows: [row('a')] }], t))
    expect(kept).not.toMatch(/secret|Bob|nread|ention/)
  })
})

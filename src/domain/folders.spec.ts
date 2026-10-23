import {
  folderChatTypeOf,
  isInFolder,
  isRecommendationTaken,
  listFolders,
  readFolders,
  writeFolders,
  type Folder
} from './folders'
import { type Room } from './room'

const room = (
  id: string,
  extra: Partial<{
    kind: 'direct' | 'discussion' | 'broadcast'
    isSpace: boolean
    isPage: boolean
    directUserId: string
  }> = {}
): Pick<Room, 'id' | 'kind' | 'isSpace' | 'isPage' | 'directUserId'> => ({
  id,
  kind: 'discussion',
  isSpace: false,
  ...extra
})

const folder = (extra: Partial<Folder> = {}): Folder => ({
  name: 'Work',
  include: [],
  exclude: [],
  ...extra
})

describe('folders', () => {
  it('reads only well-formed folders, once per name', () => {
    expect(
      readFolders({
        folders: [
          { name: 'Work', color: '#2D83FF', include: ['direct', 'x'] },
          { name: 'Work' },
          { name: '' },
          { name: 'Fun', color: 'red', exclude: ['!a', 3], emoji: '🎉' },
          'x'
        ]
      })
    ).toEqual([
      { name: 'Work', color: '#2D83FF', include: ['direct'], exclude: [] },
      { name: 'Fun', emoji: '🎉', include: [], exclude: ['!a'] }
    ])
    expect(readFolders(undefined)).toEqual([])
    expect(readFolders({ folders: 'x' })).toEqual([])
  })

  it('writes back what it reads, without the empty parts', () => {
    const folders = [folder({ include: ['bot'] }), folder({ name: 'Fun' })]
    expect(writeFolders(folders)).toEqual({
      folders: [{ name: 'Work', include: ['bot'] }, { name: 'Fun' }]
    })
    expect(readFolders(writeFolders(folders))).toEqual(folders)
  })

  it('keeps the saved order, then the folders only tags know, by name', () => {
    const entries = [
      { room: room('!a'), folders: ['Zed', 'Work'] },
      { room: room('!b'), folders: ['Alpha'] }
    ]
    expect(
      listFolders([folder({ name: 'Work' })], entries).map(f => f.name)
    ).toEqual(['Work', 'Alpha', 'Zed'])
  })

  it('tells the kind of a chat', () => {
    expect(folderChatTypeOf(room('!a', { kind: 'direct' }))).toBe('direct')
    expect(
      folderChatTypeOf(
        room('!a', { kind: 'direct', directUserId: '@bot_alice:x' })
      )
    ).toBe('bot')
    expect(folderChatTypeOf(room('!a'))).toBe('group')
    expect(folderChatTypeOf(room('!a', { kind: 'broadcast' }))).toBe(
      'broadcast'
    )
    expect(folderChatTypeOf(room('!a', { isPage: true }))).toBe('broadcast')
    expect(folderChatTypeOf(room('!a', { isSpace: true }))).toBeNull()
  })

  it('holds the chats picked one by one (old folders)', () => {
    expect(isInFolder({ room: room('!a'), folders: ['Work'] }, folder())).toBe(
      true
    )
    expect(isInFolder({ room: room('!a') }, folder())).toBe(false)
  })

  it('holds every chat of the kinds it takes in, a new one too', () => {
    const directs = folder({ include: ['direct'] })
    expect(
      isInFolder({ room: room('!new', { kind: 'direct' }) }, directs)
    ).toBe(true)
    expect(isInFolder({ room: room('!g') }, directs)).toBe(false)
    expect(
      isInFolder(
        { room: room('!b', { kind: 'direct', directUserId: '@hermes_x:y' }) },
        directs
      )
    ).toBe(false)
  })

  it('keeps out the excluded chats and the spaces, whatever else says', () => {
    const groups = folder({ include: ['group'], exclude: ['!a'] })
    expect(isInFolder({ room: room('!a'), folders: ['Work'] }, groups)).toBe(
      false
    )
    expect(isInFolder({ room: room('!b') }, groups)).toBe(true)
    expect(
      isInFolder(
        { room: room('!s', { isSpace: true }), folders: ['Work'] },
        groups
      )
    ).toBe(false)
  })

  it('offers a recommendation while no folder takes in exactly its kind', () => {
    expect(isRecommendationTaken('direct', [])).toBe(false)
    expect(
      isRecommendationTaken('direct', [folder({ include: ['direct', 'bot'] })])
    ).toBe(false)
    expect(
      isRecommendationTaken('direct', [folder({ include: ['direct'] })])
    ).toBe(true)
  })
})

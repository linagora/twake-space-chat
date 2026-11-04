import { roomIdOfPath } from './openRoom'

describe('roomIdOfPath', () => {
  it.each([
    ['/rooms/!a:hs', '!a:hs'],
    ['/rooms/%21a%3Ahs', '!a:hs'],
    ['/rooms/!a:hs/new', '!a:hs'],
    ['/rooms/!a:hs/contacts', '!a:hs'],
    ['/embed/rooms/!a:hs', '!a:hs']
  ])('reads the room of %s', (path, roomId) => {
    expect(roomIdOfPath(path)).toBe(roomId)
  })

  it.each([
    '/',
    '/new',
    '/settings',
    '/rooms/',
    '/rooms/not-a-room',
    '/rooms/%E0%A4%A'
  ])('finds no room in %s', path => {
    expect(roomIdOfPath(path)).toBeNull()
  })
})

import { createHubPath, createPath } from './createPath'

/*
 * Need (D326, AGENTS.md « Create »): Create opens beside the open room
 * (`/rooms/:id/new`), at `/new` when no room is open, under `/embed/` inside
 * Twake Space.
 */

describe('where Create opens', () => {
  it('at /new when no room is open', () => {
    expect(createHubPath('/')).toBe('/new')
    expect(createHubPath('/activity')).toBe('/new')
  })

  it('beside the open room', () => {
    expect(createHubPath('/rooms/!a:x/info')).toBe('/rooms/!a:x/new')
  })

  it('under /embed/ inside Twake Space', () => {
    expect(createHubPath('/embed/rooms/!a:x')).toBe('/embed/new')
  })

  it('a kind with no room open, at /new/<kind>', () => {
    expect(createPath('group', '/')).toBe('/new/group')
  })
})

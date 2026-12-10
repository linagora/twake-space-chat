// Clément, 2026-12-03: a link to a room in a message shows a card with one
// button that depends on the reader. This is the choice of that button.
import { roomCardAction } from './roomLinkCard'
import { type RoomPreview } from './roomManagement'

const preview = (overrides: Partial<RoomPreview> = {}): RoomPreview => ({
  roomId: '!club:other.org',
  alias: null,
  name: 'Club',
  topic: null,
  memberCount: 3,
  access: 'open',
  kind: 'channel',
  avatarUrl: null,
  isJoined: false,
  ...overrides
})

const ask = (
  overrides: Partial<Parameters<typeof roomCardAction>[0]> = {}
): ReturnType<typeof roomCardAction> =>
  roomCardAction({
    inList: false,
    preview: preview(),
    isEncrypted: false,
    justAsked: false,
    ...overrides
  })

describe('roomCardAction', () => {
  it('opens a room that is in the room list, whatever the preview says', () => {
    expect(ask({ inList: true, preview: undefined })).toBe('open')
    expect(ask({ inList: true, preview: null })).toBe('open')
    expect(
      ask({ inList: true, preview: preview({ access: 'approval' }) })
    ).toBe('open')
  })

  it('opens a room the summary says the reader is in', () => {
    expect(ask({ preview: preview({ isJoined: true }) })).toBe('open')
  })

  it('joins a room open to anyone the reader is not in', () => {
    expect(ask()).toBe('join')
  })

  it('asks to join a room on request', () => {
    expect(ask({ preview: preview({ access: 'approval' }) })).toBe('ask')
  })

  it('says the request is sent once the reader asked, before or just now', () => {
    expect(
      ask({ preview: preview({ access: 'approval', hasAsked: true }) })
    ).toBe('asked')
    expect(
      ask({ preview: preview({ access: 'approval' }), justAsked: true })
    ).toBe('asked')
  })

  it('offers nothing for a room the server cannot describe', () => {
    expect(ask({ preview: null })).toBe('none')
  })

  it('offers nothing while the summary is coming', () => {
    expect(ask({ preview: undefined })).toBe('none')
  })

  it('only offers to view a room that is not in the list, in an encrypted room (D211)', () => {
    expect(ask({ isEncrypted: true, preview: undefined })).toBe('view')
    expect(ask({ isEncrypted: true, preview: null })).toBe('view')
    // Even when another screen already asked: the card follows the room it is in
    expect(ask({ isEncrypted: true })).toBe('view')
  })

  it('still opens a known room in an encrypted room', () => {
    expect(ask({ isEncrypted: true, inList: true, preview: undefined })).toBe(
      'open'
    )
  })
})

import { buildNewRoom, newRoomKind, type CreateValues } from './roomForm'

/*
 * Need (D945): a forum is a room of kind `forum`, in the clear unless the
 * creator asks, never public with encryption (a public room is in the clear).
 */

const VALUES: CreateValues = {
  name: 'Feedback',
  topic: 'Bugs and ideas',
  parent: '',
  isPublic: false,
  isEncrypted: false,
  access: 'open',
  allowsReactions: true,
  slug: ''
}

describe('the room a Create page makes for a forum', () => {
  it('has the kind forum', () => {
    expect(newRoomKind('forum' as never)).toBe('forum')
  })

  it('carries its name and topic, in no space, in the clear', () => {
    const room = buildNewRoom('forum' as never, VALUES)

    expect(room).toMatchObject({
      name: 'Feedback',
      topic: 'Bugs and ideas',
      kind: 'forum',
      parentSpaceId: null
    })
    expect(room.isEncrypted).toBeFalsy()
  })

  it('is encrypted when the creator asked', () => {
    expect(
      buildNewRoom('forum' as never, { ...VALUES, isEncrypted: true })
        .isEncrypted
    ).toBe(true)
  })

  it('has no broadcast page', () => {
    expect(buildNewRoom('forum' as never, VALUES).page).toBeUndefined()
  })
})

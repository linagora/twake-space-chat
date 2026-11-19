// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
// Feedback 2026-11-19: a Broadcast just created, then its type (who follows
// it) changed from its settings, ended in an error.
import { startUser, type ChatUser } from './chatUsers'

const RUN = String(Date.now())
const ACCESSES = ['open', 'approval', 'invitation'] as const
const RULES = ['invite', 'knock', 'public'] as const

describe('changing the access of a new Broadcast, on a real Synapse', () => {
  let owner: ChatUser

  beforeAll(async () => {
    owner = await startUser(`bcast${RUN}`)
  }, 120_000)

  afterAll(() => {
    owner.chat.stop()
  })

  describe.each(ACCESSES)('a Broadcast created %s', access => {
    it.each(RULES)('can change to %s', async rule => {
      const made = await owner.app.rooms.createRoom(
        {
          name: `News ${access} ${rule}`,
          topic: '',
          kind: 'page',
          parentSpaceId: null,
          page: {
            access: access === 'invitation' ? 'invite' : access,
            allowsReactions: true,
            slug: `n${RUN}${access}${rule}`
          }
        } as never,
        'pointer'
      )
      if (!made.ok) throw new Error(made.error)

      const saved = await owner.app.rooms.saveRoomAccess(
        made.roomId,
        { joinRule: rule, isListed: rule !== 'invite' },
        'pointer'
      )

      expect(saved).toEqual({ ok: true })
    })
  })

  it('turns the public page of an open Broadcast off, then on', async () => {
    const made = await owner.app.rooms.createRoom(
      {
        name: 'Page switch',
        topic: '',
        kind: 'page',
        parentSpaceId: null,
        page: { access: 'open', allowsReactions: true, slug: `s${RUN}` }
      } as never,
      'pointer'
    )
    if (!made.ok) throw new Error(made.error)

    expect(
      await owner.app.rooms.setChannelPublicPage(made.roomId, false, 'pointer')
    ).toEqual({ ok: true })
    expect(
      await owner.app.rooms.setChannelPublicPage(made.roomId, true, 'pointer')
    ).toEqual({ ok: true })
  })

  it('moves a new Broadcast into a space', async () => {
    const space = await owner.app.rooms.createRoom(
      { name: 'Team', topic: '', kind: 'space', parentSpaceId: null },
      'pointer'
    )
    if (!space.ok) throw new Error(space.error)
    const made = await owner.app.rooms.createRoom(
      {
        name: 'Moved',
        topic: '',
        kind: 'page',
        parentSpaceId: null,
        page: { access: 'open', allowsReactions: true, slug: `m${RUN}` }
      } as never,
      'pointer'
    )
    if (!made.ok) throw new Error(made.error)

    expect(
      await owner.app.rooms.moveToSpace(made.roomId, space.roomId, 'pointer')
    ).toEqual({ ok: true })
  })
})

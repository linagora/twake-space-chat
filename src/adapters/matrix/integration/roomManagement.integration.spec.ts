// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
import { startUser, waitFor, type ChatUser } from './chatUsers'

const RUN = String(Date.now())

describe('room management on a real Synapse', () => {
  let owner: ChatUser
  let guest: ChatUser
  let spaceId: string
  let channelId: string

  beforeAll(async () => {
    owner = await startUser(`owner${RUN}`)
    guest = await startUser(`guest${RUN}`)
  }, 120_000)

  afterAll(() => {
    owner.chat.stop()
    guest.chat.stop()
  })

  it('creates a space and a broadcast channel inside it', async () => {
    const space = await owner.app.rooms.createRoom(
      { name: 'Team', topic: 'All of us', kind: 'space', parentSpaceId: null },
      'pointer'
    )
    if (!space.ok) throw new Error(space.error)
    spaceId = space.roomId
    const channel = await owner.app.rooms.createRoom(
      {
        name: 'News',
        topic: '',
        kind: 'broadcast',
        parentSpaceId: spaceId
      },
      'pointer'
    )
    if (!channel.ok) throw new Error(channel.error)
    channelId = channel.roomId

    const listed = await waitFor(async () => {
      const rooms = await owner.app.rooms.fetchRoomList()
      const found = rooms.find(entry => entry.room.id === channelId)
      return found?.room.parentSpaceIds.includes(spaceId) ? found : null
    })
    expect(listed.room.kind).toBe('broadcast')
    // D17: channels and spaces are in the clear
    expect(
      owner.chat.client.getRoom(channelId)?.hasEncryptionStateEvent()
    ).toBe(false)
    expect(owner.chat.client.getRoom(spaceId)?.hasEncryptionStateEvent()).toBe(
      false
    )
  })

  it('saves the colour of the page in its state and reads it back (Dxxx)', async () => {
    expect(
      await owner.app.pages.savePageStyle(
        channelId,
        { accentColor: '#9E83E8' },
        'pointer'
      )
    ).toEqual({ ok: true })
    const state = (await owner.chat.client.getStateEvent(
      channelId,
      'app.twake.chat.page_style',
      ''
    )) as { accent_color?: string }
    expect(state.accent_color).toBe('#9E83E8')
    // What the info shows once the sync brings the event back
    await waitFor(async () =>
      (await owner.app.pages.fetchPageStyle(channelId)).accentColor ===
      '#9E83E8'
        ? true
        : null
    )
  })

  it('invites a member, who sees the invitation and accepts it', async () => {
    const guestId = guest.chat.client.getUserId() ?? ''
    expect(
      await owner.app.members.inviteMember(spaceId, guestId, 'pointer')
    ).toEqual({
      ok: true
    })

    const invite = await waitFor(async () =>
      (await guest.app.rooms.fetchInvites()).find(
        entry => entry.roomId === spaceId
      )
    )
    expect(invite).toMatchObject({ name: 'Team', isSpace: true })
    expect(
      await guest.app.rooms.answerInvite(spaceId, true, 'pointer')
    ).toEqual({
      ok: true
    })
    await waitFor(async () =>
      (await guest.app.rooms.fetchRoomList()).some(
        entry => entry.room.id === spaceId
      )
    )
    expect(
      (await guest.app.rooms.fetchInvites()).some(
        entry => entry.roomId === spaceId
      )
    ).toBe(false)
  })

  it('lets a member of the space find and join its channel', async () => {
    const children = await waitFor(async () => {
      const found = await guest.app.rooms.fetchSpaceChildren(spaceId)
      return found.length > 0 ? found : null
    })
    expect(children).toEqual([
      expect.objectContaining({
        roomId: channelId,
        name: 'News',
        isJoined: false
      })
    ])

    expect(await guest.app.rooms.joinRoom(channelId, 'pointer')).toEqual({
      ok: true
    })
    await waitFor(async () =>
      (await guest.app.rooms.fetchRoomList()).some(
        entry => entry.room.id === channelId
      )
    )
  })

  it('lets a member announce bot commands, which the composer offers (MSC4332)', async () => {
    const guestId = guest.chat.client.getUserId() ?? ''

    // The guest, as a bot would, announces what it answers
    await guest.chat.client.sendStateEvent(
      channelId,
      'org.matrix.msc4332.commands' as never,
      {
        commands: [
          {
            syntax: 'leave {days} {reason...}',
            description: { 'm.text': [{ body: 'Ask for days off' }] }
          }
        ]
      } as never,
      guestId
    )
    const commands = await waitFor(async () => {
      const found = await owner.app.messages.fetchBotCommands(channelId)
      return found.length > 0 ? found : null
    })
    const members = await owner.app.members.fetchMembers(channelId)

    expect(commands[0]).toMatchObject({
      botUserId: guestId,
      name: 'leave',
      argumentNames: ['days', 'reason'],
      isLastArgumentVariadic: true
    })
    expect(members.find(member => member.userId === guestId)?.isBot).toBe(true)
  })

  it('lists members with their roles and what each may do', async () => {
    const members = await waitFor(async () => {
      const found = await owner.app.members.fetchMembers(channelId)
      return found.length === 2 ? found : null
    })
    const ownerPermissions = await owner.app.rooms.fetchPermissions(channelId)
    const guestPermissions = await waitFor(async () => {
      const permissions = await guest.app.rooms.fetchPermissions(channelId)
      return permissions.ownPowerLevel === 0 ? permissions : null
    })

    expect(members.map(member => member.role)).toEqual(['admin', 'member'])
    expect(ownerPermissions).toMatchObject({
      canEditSettings: true,
      canRemove: true
    })
    expect(guestPermissions.canEditSettings).toBe(false)
  })

  it('renames the channel, then the guest leaves it', async () => {
    expect(
      await owner.app.rooms.saveRoomSettings(
        channelId,
        { name: 'Announcements' },
        'keyboard'
      )
    ).toEqual({ ok: true })
    await waitFor(async () =>
      (await guest.app.rooms.fetchRoomList()).some(
        entry => entry.room.name === 'Announcements'
      )
    )

    expect(await guest.app.rooms.leaveRoom(channelId, 'pointer')).toEqual({
      ok: true
    })
    await waitFor(async () =>
      (await guest.app.rooms.fetchRoomList()).every(
        entry => entry.room.id !== channelId
      )
    )
  })

  it('starts a direct conversation that the other user sees as direct', async () => {
    const guestId = guest.chat.client.getUserId() ?? ''

    const direct = await owner.app.rooms.startDirectChat(guestId, 'pointer')
    if (!direct.ok) throw new Error(direct.error)
    const invite = await waitFor(async () =>
      (await guest.app.rooms.fetchInvites()).find(
        entry => entry.roomId === direct.roomId
      )
    )

    expect(invite.isDirect).toBe(true)
  })

  it('lists a member who wrote nothing in the last page, on a new device', async () => {
    const guestId = guest.chat.client.getUserId() ?? ''
    const created = await owner.app.rooms.createRoom(
      { name: 'Quiet', topic: '', kind: 'discussion', parentSpaceId: null },
      'pointer'
    )
    if (!created.ok) throw new Error(created.error)
    const { roomId } = created
    await owner.app.members.inviteMember(roomId, guestId, 'pointer')
    await waitFor(async () =>
      (await guest.app.rooms.fetchInvites()).find(
        entry => entry.roomId === roomId
      )
    )
    expect(await guest.app.rooms.joinRoom(roomId, 'pointer')).toEqual({
      ok: true
    })
    // Sliding sync sends only the members of the messages it sends: the
    // join of the guest falls out of a page of 20
    for (let index = 0; index < 25; index += 1)
      await owner.app.messages.sendMessage(roomId, `news ${String(index)}`, {
        input: 'keyboard'
      })
    const later = await startUser(`owner${RUN}`, { isNewDevice: true })
    try {
      await waitFor(async () =>
        Promise.resolve(later.chat.client.getRoom(roomId))
      )
      const members = await later.app.members.fetchMembers(roomId)

      expect(members.map(member => member.userId)).toContain(guestId)
    } finally {
      later.chat.stop()
    }
  })

  it('opens the existing direct conversation instead of a second one', async () => {
    const guestId = guest.chat.client.getUserId() ?? ''
    const first = await owner.app.rooms.startDirectChat(guestId, 'pointer')
    if (!first.ok) throw new Error(first.error)
    // The client learns its own m.direct through the sync
    await waitFor(async () =>
      Promise.resolve(
        owner.chat.client
          .getAccountData('m.direct' as never)
          ?.getContent<Record<string, string[]>>()
          [guestId]?.includes(first.roomId)
      )
    )

    const second = await owner.app.rooms.startDirectChat(guestId, 'pointer')

    expect(second).toEqual({ ok: true, roomId: first.roomId })
  })

  it('finds the direct room again when m.direct was lost, on either side', async () => {
    const alice = await startUser(`dmalice${RUN}`)
    const bob = await startUser(`dmbob${RUN}`)
    try {
      const aliceId = alice.chat.client.getUserId() ?? ''
      const bobId = bob.chat.client.getUserId() ?? ''
      const created = await alice.app.rooms.startDirectChat(bobId, 'pointer')
      if (!created.ok) throw new Error(created.error)
      await waitFor(async () =>
        Promise.resolve(
          bob.chat.client.getRoom(created.roomId) ? true : undefined
        )
      )
      await bob.chat.client.joinRoom(created.roomId)
      await waitFor(async () =>
        Promise.resolve(
          bob.chat.client.getRoom(created.roomId)?.getMyMembership() === 'join'
            ? true
            : undefined
        )
      )
      // The loss that made Bob open a second room: m.direct without Alice
      await bob.chat.client.setAccountData('m.direct' as never, {})
      await alice.chat.client.setAccountData('m.direct' as never, {})
      await waitFor(async () =>
        Promise.resolve(
          Object.keys(
            bob.chat.client
              .getAccountData('m.direct' as never)
              ?.getContent<object>() ?? {
              lost: true
            }
          ).length === 0
            ? true
            : undefined
        )
      )

      expect(await bob.app.rooms.startDirectChat(aliceId, 'pointer')).toEqual({
        ok: true,
        roomId: created.roomId
      })
      expect(await alice.app.rooms.startDirectChat(bobId, 'pointer')).toEqual({
        ok: true,
        roomId: created.roomId
      })
    } finally {
      alice.chat.stop()
      bob.chat.stop()
    }
  }, 60_000)
})

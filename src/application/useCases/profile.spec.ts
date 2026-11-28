import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'

import {
  makeApproveIdentity,
  makeFetchIdentityWarnings,
  makeFetchIdentityNeedsApproval,
  makeTrackProfileOpened
} from './profile'

describe('fetchIdentityWarnings', () => {
  it('names only the members whose identity changed', async () => {
    const encryption = new InMemoryEncryption({ validKey: 'k' })
    encryption.changedIdentities.add('@bob:t')
    const roomManagement = new InMemoryRoomManagement()
    roomManagement.members.set('!a', [
      {
        userId: '@bob:t',
        name: 'Bob',
        avatarUrl: null,
        powerLevel: 0,
        role: 'member',
        isInvited: false,
        isBot: false,
        isReadOnly: false,
        isCreator: false,
        isOwner: false
      },
      {
        userId: '@zoe:t',
        name: 'Zoé',
        avatarUrl: null,
        powerLevel: 0,
        role: 'member',
        isInvited: false,
        isBot: false,
        isReadOnly: false,
        isCreator: false,
        isOwner: false
      }
    ])

    const warnings = await makeFetchIdentityWarnings({
      roomManagement,
      encryption
    })('!a')

    expect(warnings).toEqual([{ userId: '@bob:t', name: 'Bob' }])
  })
})

// #1361, decision of 2026-11-28: a failed /members gives the members
// already known by default; their identity warnings still show.
describe('fetchIdentityWarnings when the full member list cannot be read (#1361)', () => {
  it('still names the known members whose identity changed', async () => {
    const encryption = new InMemoryEncryption({ validKey: 'k' })
    encryption.changedIdentities.add('@bob:t')
    const roomManagement = new InMemoryRoomManagement()
    roomManagement.members.set('!a', [
      {
        userId: '@bob:t',
        name: 'Bob',
        avatarUrl: null,
        powerLevel: 0,
        role: 'member',
        isInvited: false,
        isBot: false,
        isReadOnly: false,
        isCreator: false,
        isOwner: false
      }
    ])
    roomManagement.membersUnreadable.add('!a')

    const warnings = await makeFetchIdentityWarnings({
      roomManagement,
      encryption
    })('!a')

    expect(warnings).toEqual([{ userId: '@bob:t', name: 'Bob' }])
  })
})

describe('profile', () => {
  it('tracks where a profile was opened from, never whose it is', () => {
    const analytics = new InMemoryAnalytics()

    makeTrackProfileOpened({ analytics })('!a', 'mention', 'pointer')

    expect(analytics.events).toEqual([
      {
        name: 'profile_opened',
        roomId: '!a',
        source: 'mention',
        input: 'pointer'
      }
    ])
  })

  it('asks for an approval only after an identity changed, and not once approved', async () => {
    const encryption = new InMemoryEncryption({ validKey: 'k' })
    encryption.changedIdentities.add('@bob:t')
    const needsApproval = makeFetchIdentityNeedsApproval({ encryption })

    const before = await needsApproval('@bob:t')
    await makeApproveIdentity({
      encryption,
      analytics: new InMemoryAnalytics()
    })('@bob:t', 'pointer')

    expect(before).toBe(true)
    expect(await needsApproval('@bob:t')).toBe(false)
    expect(await needsApproval('@zoe:t')).toBe(false)
  })
})

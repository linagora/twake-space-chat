/** @jest-environment jsdom */
import { StorageTeamsPusher } from './StorageTeamsPusher'

const KEY = { appId: 'teams.activity', pushkey: 'random' }

describe('StorageTeamsPusher', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('reads back what it wrote, per account', () => {
    new StorageTeamsPusher('alice').write(KEY)

    expect(new StorageTeamsPusher('alice').read()).toEqual(KEY)
    expect(new StorageTeamsPusher('carol').read()).toBe(null)
  })

  it.each(['{nope', '"text"', '{"appId":"teams.activity"}'])(
    'ignores damaged content, %s',
    content => {
      localStorage.setItem('twake-chat.teams-pusher:alice', content)

      expect(new StorageTeamsPusher('alice').read()).toBe(null)
    }
  )

  it('forgets at sign-out', () => {
    const kept = new StorageTeamsPusher('alice')
    kept.write(KEY)
    kept.clear()

    expect(kept.read()).toBe(null)
  })
})

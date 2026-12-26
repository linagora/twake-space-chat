import { type KeptTeamsPusher } from '@/application/ports/TeamsPairing'
import { type TeamsPusher, type TeamsPusherKey } from '@/domain/teamsPusher'
import { InMemoryPushPusher } from '@/test/fakes/InMemoryPush'

import { makePairTeamsTab, type PairTeamsTab } from './pairTeamsTab'

const PAIRED: TeamsPusher = {
  appId: 'teams.activity',
  pushkey: 'random',
  data: { url: 'https://teams.test/push' }
}

function setup(): {
  pair: jest.Mock<Promise<TeamsPusher>>
  kept: KeptTeamsPusher
  pusher: InMemoryPushPusher
  pairTeamsTab: PairTeamsTab
} {
  let key: TeamsPusherKey | null = null
  const kept: KeptTeamsPusher = {
    read: () => key,
    write: written => {
      key = written
    }
  }
  const pair = jest.fn(() => Promise.resolve(PAIRED))
  const pusher = new InMemoryPushPusher()
  const pairTeamsTab = makePairTeamsTab({ pairing: { pair }, kept, pusher })
  return { pair, kept, pusher, pairTeamsTab }
}

describe('pairTeamsTab', () => {
  it('pairs at the first start and sets the pusher of the answer', async () => {
    const { pusher, pairTeamsTab } = setup()

    await pairTeamsTab('fr')

    expect([...pusher.teamsPushers.values()]).toEqual([PAIRED])
  })

  it('pairs no more while the homeserver holds the pusher', async () => {
    const { pair, pairTeamsTab } = setup()

    await pairTeamsTab('fr')
    await pairTeamsTab('fr')

    expect(pair).toHaveBeenCalledTimes(1)
  })

  it('pairs again once the homeserver has lost the pusher', async () => {
    const { pair, pusher, pairTeamsTab } = setup()

    await pairTeamsTab('fr')
    pusher.teamsPushers.clear()
    await pairTeamsTab('fr')

    expect(pair).toHaveBeenCalledTimes(2)
    expect(pusher.teamsPushers.size).toBe(1)
  })

  it('keeps the key before it sets the pusher, so that no pusher is unknown', async () => {
    const { kept, pusher, pairTeamsTab } = setup()
    jest.spyOn(pusher, 'saveTeamsPusher').mockRejectedValue(new Error('down'))

    await expect(pairTeamsTab('fr')).rejects.toThrow('down')

    expect(kept.read()).toEqual({ appId: 'teams.activity', pushkey: 'random' })
  })
})

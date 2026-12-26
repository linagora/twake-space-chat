import { type PushPusher } from '@/application/ports/PushPusher'
import {
  type KeptTeamsPusher,
  type TeamsPairing
} from '@/application/ports/TeamsPairing'

export type PairTeamsTab = (lang: string) => Promise<void>

export function makePairTeamsTab(deps: {
  pairing: TeamsPairing
  kept: KeptTeamsPusher
  pusher: Pick<PushPusher, 'hasTeamsPusher' | 'saveTeamsPusher'>
}): PairTeamsTab {
  const { pairing, kept, pusher } = deps

  return async lang => {
    const key = kept.read()
    if (key && (await pusher.hasTeamsPusher(key))) return
    const paired = await pairing.pair()
    kept.write({ appId: paired.appId, pushkey: paired.pushkey })
    await pusher.saveTeamsPusher(paired, lang)
  }
}

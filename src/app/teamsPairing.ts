import { StorageTeamsPusher } from '@/adapters/browser/StorageTeamsPusher'
import { type MatrixCredentials } from '@/adapters/matrix/matrixLogin'
import {
  endTeamsPairing,
  HttpTeamsPairing
} from '@/adapters/teams/HttpTeamsPairing'
import { fetchTeamsToken } from '@/adapters/teams/TeamsJsHost'
import { makePairTeamsTab } from '@/application/useCases/pairTeamsTab'

import { type AppConfig } from './config'
import { type MatrixServices } from './matrixSession'

// Two accounts of Teams may use one Matrix account: each one is notified
function keptPusherOf(
  { teamsTenant }: AppConfig,
  userId: string
): StorageTeamsPusher {
  return new StorageTeamsPusher((teamsTenant?.account ?? '') + userId)
}

export async function pairAccount(
  config: AppConfig,
  { userId, isSupervised }: MatrixCredentials,
  { session, pushPusher }: Pick<MatrixServices, 'session' | 'pushPusher'>
): Promise<void> {
  const serviceUrl = config.teamsNotificationServiceUrl
  if (serviceUrl === null || isSupervised) return
  const pairTeamsTab = makePairTeamsTab({
    pairing: new HttpTeamsPairing(serviceUrl, {
      fetchTeamsToken,
      fetchOpenIdToken: async () =>
        (await session.getOpenIdToken()).access_token
    }),
    kept: keptPusherOf(config, userId),
    pusher: pushPusher
  })
  await pairTeamsTab(document.documentElement.lang)
}

export async function unpairAccount(
  config: AppConfig,
  userId: string
): Promise<void> {
  const serviceUrl = config.teamsNotificationServiceUrl
  const kept = keptPusherOf(config, userId)
  const key = kept.read()
  kept.clear()
  if (serviceUrl && key) await endTeamsPairing(serviceUrl, key.pushkey)
}

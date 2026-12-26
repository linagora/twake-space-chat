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

export async function pairAccount(
  { teamsNotificationServiceUrl: serviceUrl }: AppConfig,
  { userId, isSupervised }: MatrixCredentials,
  { session, pushPusher }: Pick<MatrixServices, 'session' | 'pushPusher'>
): Promise<void> {
  if (serviceUrl === null || isSupervised) return
  const pairTeamsTab = makePairTeamsTab({
    pairing: new HttpTeamsPairing(serviceUrl, {
      fetchTeamsToken,
      fetchOpenIdToken: async () =>
        (await session.getOpenIdToken()).access_token
    }),
    kept: new StorageTeamsPusher(userId),
    pusher: pushPusher
  })
  await pairTeamsTab(document.documentElement.lang)
}

export async function unpairAccount(
  { teamsNotificationServiceUrl: serviceUrl }: AppConfig,
  userId: string
): Promise<void> {
  const kept = new StorageTeamsPusher(userId)
  const key = kept.read()
  kept.clear()
  if (serviceUrl && key) await endTeamsPairing(serviceUrl, key.pushkey)
}

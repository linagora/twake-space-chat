import {
  indexedDbSessionVault,
  scopedSessionVault,
  type SessionVault
} from '@/adapters/matrix/persistentSession'

import { type AppConfig } from './config'

const browserVault = indexedDbSessionVault()

// Teams opens the tab of every tenant in the same storage: an account of one
// must never show in the tab of another
export function vaultOf({
  teamsTenant
}: Pick<AppConfig, 'teamsTenant'>): SessionVault {
  return teamsTenant?.account
    ? scopedSessionVault(browserVault, teamsTenant.account)
    : browserVault
}

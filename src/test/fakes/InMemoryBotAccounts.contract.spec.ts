import { describeBotAccountsContract } from '@/application/ports/contracts/BotAccounts.contract'

import { InMemoryBotAccounts } from './InMemoryBotAccounts'

describe('InMemoryBotAccounts as BotAccounts', () => {
  describeBotAccountsContract(() => {
    const suspendedId = '@bot.alice.sus:localhost'
    const suspended = new InMemoryBotAccounts({
      bots: [{ userId: suspendedId, name: 'Sus' }]
    })
    suspended.suspendBecause(suspendedId, 'backup_changed')
    const notReadyId = '@bot.alice.new:localhost'
    const notReady = new InMemoryBotAccounts({
      bots: [{ userId: notReadyId, name: 'New' }]
    })
    notReady.breakIdentity(notReadyId)
    return Promise.resolve({
      port: new InMemoryBotAccounts(),
      quota: 5,
      unsupported: new InMemoryBotAccounts({ isSupported: false }),
      suspended: { port: suspended, userId: suspendedId },
      notReady: { port: notReady, userId: notReadyId }
    })
  })
})

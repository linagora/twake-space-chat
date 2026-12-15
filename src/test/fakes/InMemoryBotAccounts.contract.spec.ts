import { describeBotAccountsContract } from '@/application/ports/contracts/BotAccounts.contract'

import { InMemoryBotAccounts } from './InMemoryBotAccounts'

describe('InMemoryBotAccounts as BotAccounts', () => {
  describeBotAccountsContract(() =>
    Promise.resolve({
      port: new InMemoryBotAccounts(),
      quota: 5,
      unsupported: new InMemoryBotAccounts({ isSupported: false })
    })
  )
})

import { describeNotificationRulesContract } from '@/application/ports/contracts/NotificationRules.contract'

import { InMemoryChatRepository } from './InMemoryChatRepository'

describe('InMemoryChatRepository as NotificationRules', () => {
  describeNotificationRulesContract(() => {
    const fake = new InMemoryChatRepository({})
    return Promise.resolve({
      port: fake,
      changeElsewhere: isOn => {
        fake.changeDoNotDisturbElsewhere(isOn)
        return Promise.resolve()
      },
      settle: async read => {
        const value = await read()
        if (!value) throw new Error('Not settled')
        return value
      }
    })
  })
})

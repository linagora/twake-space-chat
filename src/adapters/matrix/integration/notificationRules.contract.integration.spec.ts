import { PushRuleKind, RuleId } from 'matrix-js-sdk'

import { describeNotificationRulesContract } from '@/application/ports/contracts/NotificationRules.contract'

import { startUser, waitFor, type ChatUser } from './chatUsers'

const RUN = String(Date.now())

describe('MatrixNotificationSettings', () => {
  const users: ChatUser[] = []
  afterAll(() => {
    for (const user of users) user.chat.stop()
  })

  let count = 0
  describeNotificationRulesContract(async () => {
    count += 1
    const name = `dnd${String(count)}${RUN}`
    const laptop = await startUser(name)
    const phone = await startUser(name, { isNewDevice: true })
    users.push(laptop, phone)
    return {
      port: laptop.chat.notificationRules,
      changeElsewhere: async isOn => {
        await phone.chat.client.setPushRuleEnabled(
          'global',
          PushRuleKind.Override,
          RuleId.Master,
          isOn
        )
      },
      settle: waitFor
    }
  })
})

// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
import { PushRuleKind, RuleId } from 'matrix-js-sdk'

import { describeNotificationRulesContract } from '@/application/ports/contracts/NotificationRules.contract'

import { startUser, waitFor, type ChatUser } from './chatUsers'

const RUN = String(Date.now())

describe('MatrixNotificationSettings', () => {
  const users: ChatUser[] = []
  afterAll(() => {
    for (const user of users) user.chat.stop()
  })

  // A new user for each case, so that the rule starts off; the other device
  // of the same user plays the other client (Element, a phone)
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

import { type MatrixClient, type MatrixEvent } from 'matrix-js-sdk'

import { MatrixNotificationSettings } from './MatrixNotificationSettings'

describe('MatrixNotificationSettings', () => {
  it('rings for the call under both names of the ring of MSC4075', async () => {
    const addPushRule = jest.fn().mockResolvedValue({})
    const client = {
      addPushRule,
      getAccountData: () => undefined
    } as Partial<MatrixClient> as MatrixClient

    await new MatrixNotificationSettings(client).saveCallRingRule()

    const rules = addPushRule.mock.calls.map(
      ([, , ruleId, body]: [
        string,
        string,
        string,
        { conditions: { key: string; pattern: string }[] }
      ]) => [ruleId, body.conditions.map(c => `${c.key}=${c.pattern}`)]
    )
    expect(rules).toEqual([
      [
        'app.twake.chat.call_ring',
        [
          'type=org.matrix.msc4075.rtc.notification',
          'content.notification_type=ring'
        ]
      ],
      [
        'app.twake.chat.call_ring_legacy',
        ['type=org.matrix.msc4075.call.notify', 'content.notify_type=ring']
      ]
    ])
  })

  it('writes only the rule that is missing', async () => {
    const addPushRule = jest.fn().mockResolvedValue({})
    const client = {
      addPushRule,
      getAccountData: () =>
        ({
          getContent: () => ({
            global: { underride: [{ rule_id: 'app.twake.chat.call_ring' }] }
          })
        }) as Partial<MatrixEvent> as MatrixEvent
    } as Partial<MatrixClient> as MatrixClient

    await new MatrixNotificationSettings(client).saveCallRingRule()

    expect(addPushRule).toHaveBeenCalledTimes(1)
  })
})

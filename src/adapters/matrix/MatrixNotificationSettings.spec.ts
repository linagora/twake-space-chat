import {
  ClientEvent,
  createClient,
  EventType,
  MatrixEvent,
  PushRuleKind,
  type MatrixClient
} from 'matrix-js-sdk'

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

/*
 * « Do not disturb » is the master push rule of the account (Clément,
 * 2026-11-10): `.m.rule.master` of `global.override` (Matrix spec, push
 * rules), on while enabled. It is read from the push rules the sync brings
 * (`m.push_rules` account data), written through the enable endpoint of the
 * push rules API, and followed live when another client changes it.
 */
describe('MatrixNotificationSettings, « Do not disturb »', () => {
  const ME = '@me:twake.app'

  const masterRule = (enabled: boolean): Record<string, unknown> => ({
    rule_id: '.m.rule.master',
    default: true,
    enabled,
    conditions: [],
    actions: []
  })

  /** Push rules as Synapse sends them, the master rule first. */
  const pushRules = (master: boolean | null): Record<string, unknown> => ({
    global: {
      override: [
        ...(master === null ? [] : [masterRule(master)]),
        {
          rule_id: '.m.rule.suppress_notices',
          default: true,
          enabled: true,
          conditions: [
            { kind: 'event_match', key: 'content.msgtype', pattern: 'm.notice' }
          ],
          actions: []
        }
      ],
      underride: []
    }
  })

  const pushRulesEvent = (content: Record<string, unknown>): MatrixEvent =>
    new MatrixEvent({ type: EventType.PushRules, content })

  /** A real client of the SDK, its push rules in its store as after a sync. */
  const clientWith = (master: boolean | null): MatrixClient => {
    const client = createClient({
      baseUrl: 'https://matrix.twake.app',
      userId: ME
    })
    client.store.storeAccountDataEvents([pushRulesEvent(pushRules(master))])
    return client
  }

  /** Another client changed the rules: the sync brings them, the SDK tells. */
  const syncBrings = (
    client: MatrixClient,
    content: Record<string, unknown>,
    type: string = EventType.PushRules
  ): void => {
    const event = new MatrixEvent({ type, content })
    const before = client.getAccountData(type as never)
    client.store.storeAccountDataEvents([event])
    client.emit(ClientEvent.AccountData, event, before)
  }

  it('is on while the master rule is enabled', async () => {
    const rules = new MatrixNotificationSettings(clientWith(true))

    expect(await rules.fetchDoNotDisturb()).toBe(true)
  })

  it('is off while the master rule is disabled', async () => {
    const rules = new MatrixNotificationSettings(clientWith(false))

    expect(await rules.fetchDoNotDisturb()).toBe(false)
  })

  it('is off before the first sync brought any push rule', async () => {
    const client = createClient({
      baseUrl: 'https://matrix.twake.app',
      userId: ME
    })

    expect(
      await new MatrixNotificationSettings(client).fetchDoNotDisturb()
    ).toBe(false)
  })

  it('is off on a server whose rules have no master rule', async () => {
    const rules = new MatrixNotificationSettings(clientWith(null))

    expect(await rules.fetchDoNotDisturb()).toBe(false)
  })

  it('turns on by enabling the master rule through the push rules API', async () => {
    const client = clientWith(false)
    const enable = jest
      .spyOn(client, 'setPushRuleEnabled')
      .mockResolvedValue({})

    const result = await new MatrixNotificationSettings(
      client
    ).saveDoNotDisturb(true)

    expect(result).toEqual({ ok: true })
    expect(enable).toHaveBeenCalledWith(
      'global',
      PushRuleKind.Override,
      '.m.rule.master',
      true
    )
  })

  it('turns off by disabling the master rule, nothing else', async () => {
    const client = clientWith(true)
    const enable = jest
      .spyOn(client, 'setPushRuleEnabled')
      .mockResolvedValue({})
    const actions = jest.spyOn(client, 'setPushRuleActions')
    const add = jest.spyOn(client, 'addPushRule')
    const remove = jest.spyOn(client, 'deletePushRule')

    const result = await new MatrixNotificationSettings(
      client
    ).saveDoNotDisturb(false)

    expect(result).toEqual({ ok: true })
    expect(enable).toHaveBeenCalledTimes(1)
    expect(enable).toHaveBeenCalledWith(
      'global',
      PushRuleKind.Override,
      '.m.rule.master',
      false
    )
    expect(actions).not.toHaveBeenCalled()
    expect(add).not.toHaveBeenCalled()
    expect(remove).not.toHaveBeenCalled()
  })

  it('says the request failed when the server refuses, and never throws', async () => {
    const client = clientWith(false)
    jest
      .spyOn(client, 'setPushRuleEnabled')
      .mockRejectedValue(
        Object.assign(new Error('nope'), { errcode: 'M_UNKNOWN' })
      )

    const result = await new MatrixNotificationSettings(
      client
    ).saveDoNotDisturb(true)

    expect(result).toEqual({ ok: false, error: 'request_failed' })
  })

  it('tells a subscriber when another client enables then disables the master rule', () => {
    const client = clientWith(false)
    const heard: boolean[] = []
    new MatrixNotificationSettings(client).subscribeDoNotDisturb(isOn =>
      heard.push(isOn)
    )

    syncBrings(client, pushRules(true))
    syncBrings(client, pushRules(false))

    expect(heard).toEqual([true, false])
  })

  it('stays quiet on other account data, and once unsubscribed', () => {
    const client = clientWith(false)
    const heard: boolean[] = []
    const stop = new MatrixNotificationSettings(client).subscribeDoNotDisturb(
      isOn => heard.push(isOn)
    )

    syncBrings(client, { ignored_users: {} }, EventType.IgnoredUserList)
    stop()
    syncBrings(client, pushRules(true))

    expect(heard).toEqual([])
  })
})

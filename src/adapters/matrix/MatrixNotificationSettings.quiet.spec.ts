import { type MatrixClient, MatrixEvent } from 'matrix-js-sdk'

import { MatrixNotificationSettings } from './MatrixNotificationSettings'

/*
 * Need of 2026-12-10 (Clément): the others of a call started without ringing
 * get a notification with the normal sound (a push, no ring). Synapse has no
 * rule for the notification of MSC4075 either: besides the two ring rules,
 * two underride rules, one for each name of it (`notification_type` of
 * `rtc.notification`, `notify_type` of the legacy `call.notify`), notify
 * with the default sound, never `ring`. Rule ids under `app.twake.chat.`
 * as the ring rules; the test does not fix them.
 */
interface Rule {
  actions: unknown[]
  conditions: { key: string; pattern: string }[]
}

async function written(): Promise<{ id: string; body: Rule }[]> {
  const addPushRule = jest.fn().mockResolvedValue({})
  const client = {
    addPushRule,
    getAccountData: () => undefined
  } as Partial<MatrixClient> as MatrixClient

  await new MatrixNotificationSettings(client).saveCallRingRule()

  return addPushRule.mock.calls.map(
    ([, , id, body]: [string, string, string, Rule]) => ({
      id,
      body
    })
  )
}

describe('the push rules of a call', () => {
  it('notifies with the default sound for a call started without ringing, under both names', async () => {
    const quietRules = (await written()).filter(({ body }) =>
      body.conditions.some(
        c => c.key.startsWith('content.') && c.pattern !== 'ring'
      )
    )

    expect(
      quietRules.map(({ body }) =>
        body.conditions.map(c => `${c.key}=${c.pattern}`)
      )
    ).toEqual([
      [
        'type=org.matrix.msc4075.rtc.notification',
        'content.notification_type=notification'
      ],
      ['type=org.matrix.msc4075.call.notify', 'content.notify_type=notify']
    ])
    for (const { body } of quietRules) {
      expect(body.actions).toContain('notify')
      expect(body.actions).toContainEqual({
        set_tweak: 'sound',
        value: 'default'
      })
      expect(JSON.stringify(body.actions)).not.toContain('ring')
    }
  })

  it('keeps the ring rules, with the ring sound', async () => {
    const rings = (await written()).filter(({ body }) =>
      body.conditions.some(c => c.pattern === 'ring')
    )

    expect(rings).toHaveLength(2)
    for (const { body } of rings) {
      expect(body.actions).toContainEqual({ set_tweak: 'sound', value: 'ring' })
    }
  })

  it('writes the rules once: a rule found is not written again', async () => {
    const first = await written()
    const addPushRule = jest.fn().mockResolvedValue({})
    const client = {
      addPushRule,
      getAccountData: () =>
        new MatrixEvent({
          type: 'm.push_rules',
          content: {
            global: {
              underride: first.map(({ id }) => ({ rule_id: id }))
            }
          }
        })
    } as Partial<MatrixClient> as MatrixClient

    await new MatrixNotificationSettings(client).saveCallRingRule()

    expect(addPushRule).not.toHaveBeenCalled()
  })
})

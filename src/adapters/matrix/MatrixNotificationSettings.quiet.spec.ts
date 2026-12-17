import { type MatrixClient, MatrixEvent } from 'matrix-js-sdk'

import { MatrixNotificationSettings } from './MatrixNotificationSettings'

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

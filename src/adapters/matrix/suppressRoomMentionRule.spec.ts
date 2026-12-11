import { type MatrixClient } from 'matrix-js-sdk'

import { writeSuppressRoomMention } from './suppressRoomMentionRule'

// Need (Clément, 2026-12-10): the « Suppress @room » rule of a room must never
// outrank the user's other override rules. `addPushRule` of the SDK puts a new
// override rule at the HIGHEST priority; at level « all » its actions notify,
// so it would beat the « Mobile off » rule of the room (D770,
// `app.twake.chat.push_off.<roomId>`) and the muted-thread rules (D60): an
// @room would be pushed despite Mobile off. The Matrix spec has the query
// parameter `after` on PUT /pushrules/global/override/{ruleId}: the rule is
// written after the LAST user-defined override rule of the account (ids not
// starting with `.`, itself excluded); with none, no `after`.

const ROOM = '!room:twake.app'
const RULE_ID = `app.twake.chat.suppress_room_mention.${ROOM}`

const rule = (rule_id: string): Record<string, unknown> => ({
  rule_id,
  default: rule_id.startsWith('.'),
  enabled: true,
  actions: []
})

interface Request {
  method: string
  path: string
  query: unknown
  body: unknown
}

/** A server whose override rules are `override`, first = highest priority. */
function setUp(override: string[]): {
  requests: Request[]
  client: MatrixClient
  addPushRule: jest.Mock
} {
  const requests: Request[] = []
  const pushRules = {
    global: {
      override: override.map(rule),
      room: [],
      underride: [],
      content: [],
      sender: []
    }
  }
  const client = {
    getUserId: () => '@me:twake.app',
    pushRules,
    getAccountData: (type: string) =>
      type === 'm.push_rules' ? { getContent: () => pushRules } : undefined,
    http: {
      authedRequest: jest.fn(
        (method: string, path: string, query?: unknown, body?: unknown) => {
          requests.push({ method, path, query, body })
          return Promise.resolve({})
        }
      )
    },
    addPushRule: jest.fn().mockResolvedValue({}),
    setPushRuleEnabled: jest.fn().mockResolvedValue({}),
    setPushRuleActions: jest.fn().mockResolvedValue({}),
    deletePushRule: jest.fn().mockResolvedValue({})
  }
  return {
    requests,
    // eslint-disable-next-line no-restricted-syntax -- a stub of the few calls used
    client: client as unknown as MatrixClient,
    addPushRule: client.addPushRule
  }
}

/** The request that writes the rule, whatever the encoding of its path. */
const writeOf = (requests: Request[]): Request | undefined =>
  requests.find(
    r =>
      r.method.toUpperCase() === 'PUT' &&
      decodeURIComponent(r.path).endsWith(
        `/pushrules/global/override/${RULE_ID}`
      )
  )

const afterOf = (request: Request | undefined): unknown =>
  (request?.query as { after?: string } | undefined)?.after

describe('« Suppress @room » rule priority', () => {
  it('is written after the last user-defined override rule, below Mobile off and the muted threads', async () => {
    const { requests, client } = setUp([
      'app.twake.chat.push_off.!a:twake.app',
      'app.twake.chat.muted_thread.$t1',
      'app.twake.chat.push_off.!b:twake.app',
      '.m.rule.master',
      '.m.rule.suppress_notices',
      '.m.rule.is_room_mention'
    ])
    await writeSuppressRoomMention(client, ROOM, true, 'all')
    const write = writeOf(requests)
    expect(write).toBeDefined()
    expect(afterOf(write)).toBe('app.twake.chat.push_off.!b:twake.app')
  })

  it('goes through the rule API with `after`, not the SDK addPushRule that puts it first', async () => {
    const { requests, client, addPushRule } = setUp([
      'app.twake.chat.push_off.!a:twake.app'
    ])
    await writeSuppressRoomMention(client, ROOM, true, 'all')
    expect(writeOf(requests)).toBeDefined()
    expect(addPushRule).not.toHaveBeenCalled()
  })

  it('names no server-defined rule (id starting with a dot) as `after`', async () => {
    const { requests, client } = setUp([
      'app.twake.chat.push_off.!a:twake.app',
      '.m.rule.master',
      '.m.rule.is_room_mention'
    ])
    await writeSuppressRoomMention(client, ROOM, true, 'all')
    expect(afterOf(writeOf(requests))).toBe(
      'app.twake.chat.push_off.!a:twake.app'
    )
  })

  it('has no `after` when the account has no user-defined override rule', async () => {
    const { requests, client } = setUp([
      '.m.rule.master',
      '.m.rule.is_room_mention'
    ])
    await writeSuppressRoomMention(client, ROOM, true, 'all')
    const write = writeOf(requests)
    expect(write).toBeDefined()
    expect(afterOf(write)).toBeUndefined()
  })

  it('never names itself as `after` when written again', async () => {
    const { requests, client } = setUp([
      'app.twake.chat.push_off.!a:twake.app',
      RULE_ID,
      '.m.rule.master'
    ])
    await writeSuppressRoomMention(client, ROOM, true, 'all')
    expect(afterOf(writeOf(requests))).toBe(
      'app.twake.chat.push_off.!a:twake.app'
    )
  })

  it('has no `after` when its own rule is the only user-defined one', async () => {
    const { requests, client } = setUp([RULE_ID, '.m.rule.master'])
    await writeSuppressRoomMention(client, ROOM, true, 'all')
    expect(afterOf(writeOf(requests))).toBeUndefined()
  })

  it('keeps the conditions and the level actions in the body', async () => {
    const { requests, client } = setUp(['app.twake.chat.push_off.!a:twake.app'])
    await writeSuppressRoomMention(client, ROOM, true, 'all')
    expect(writeOf(requests)?.body).toEqual({
      actions: ['notify', { set_tweak: 'sound', value: 'default' }],
      conditions: [
        { kind: 'event_match', key: 'room_id', pattern: ROOM },
        {
          kind: 'event_property_is',
          key: 'content.m\\.mentions.room',
          value: true
        }
      ]
    })
  })

  it('also lands after the other rules at a silent level', async () => {
    const { requests, client } = setUp(['app.twake.chat.push_off.!a:twake.app'])
    await writeSuppressRoomMention(client, ROOM, true, 'mentions')
    expect(afterOf(writeOf(requests))).toBe(
      'app.twake.chat.push_off.!a:twake.app'
    )
  })
})

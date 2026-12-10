import {
  ConditionKind,
  EventType,
  PushRuleActionName,
  PushRuleKind,
  TweakName,
  type MatrixClient
} from 'matrix-js-sdk'

import {
  CALL_QUIET_LEGACY_RULE,
  CALL_QUIET_RULE,
  CALL_RING_LEGACY_RULE,
  CALL_RING_RULE
} from '@/domain/extensions'

/**
 * Synapse has no rule for the ring of MSC4075: only `.m.rule.is_room_mention`
 * matches it, for a caller with the power to mention the room. An underride
 * rule rings whoever calls, after the rules of the rooms: a room at
 * « mentions » or « nothing » stays silent. An encrypted ring is told by
 * `.m.rule.encrypted`, as a message.
 */
export async function saveCallPushRules(
  client: MatrixClient,
  pushRules: unknown
): Promise<void> {
  const rules = pushRules as
    { global?: { underride?: { rule_id: string }[] } } | undefined
  // The ring under its two names, one rule each: MSC4075 names its type
  // and its field differently in the older one (`call.notify`). A call
  // started without ringing notifies with the default sound, no ring.
  for (const [ruleId, type, field, pattern, sound] of [
    [
      CALL_RING_RULE,
      EventType.RTCNotification,
      'notification_type',
      'ring',
      'ring'
    ],
    [
      CALL_RING_LEGACY_RULE,
      EventType.CallNotify,
      'notify_type',
      'ring',
      'ring'
    ],
    [
      CALL_QUIET_RULE,
      EventType.RTCNotification,
      'notification_type',
      'notification',
      'default'
    ],
    [
      CALL_QUIET_LEGACY_RULE,
      EventType.CallNotify,
      'notify_type',
      'notify',
      'default'
    ]
  ] as const) {
    if (rules?.global?.underride?.some(rule => rule.rule_id === ruleId))
      continue
    await client
      .addPushRule('global', PushRuleKind.Underride, ruleId, {
        actions: [
          PushRuleActionName.Notify,
          { set_tweak: TweakName.Sound, value: sound }
        ],
        conditions: [
          { kind: ConditionKind.EventMatch, key: 'type', pattern: type },
          {
            kind: ConditionKind.EventMatch,
            key: `content.${field}`,
            pattern
          }
        ]
      })
      // eslint-disable-next-line no-restricted-syntax -- expected: a rule not written now is written at the next start
      .catch(() => undefined)
  }
}

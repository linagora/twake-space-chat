import {
  ConditionKind,
  EventType,
  PushRuleActionName,
  PushRuleKind,
  TweakName,
  type MatrixClient
} from 'matrix-js-sdk'

import { expected } from '@/domain/expected'
import {
  CALL_QUIET_LEGACY_RULE,
  CALL_QUIET_RULE,
  CALL_RING_LEGACY_RULE,
  CALL_RING_RULE
} from '@/domain/extensions'

export async function saveCallPushRules(
  client: MatrixClient,
  pushRules: unknown
): Promise<void> {
  const rules = pushRules as
    { global?: { underride?: { rule_id: string }[] } } | undefined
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
      .catch(expected('a rule not written now is written at the next start'))
  }
}

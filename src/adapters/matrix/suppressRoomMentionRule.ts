import {
  ConditionKind,
  EventType,
  Method,
  PushRuleActionName,
  PushRuleKind,
  TweakName,
  type IPushRules,
  type MatrixClient,
  type PushRuleAction
} from 'matrix-js-sdk'

import { SUPPRESS_ROOM_MENTION_RULE_PREFIX } from '@/domain/extensions'
import { type NotificationLevel } from '@/domain/notifications'

/** A rule the server does not have (`M_NOT_FOUND`) is skipped; any other error is thrown. */
export function unlessNotFound(error: unknown): void {
  if ((error as { errcode?: string }).errcode !== 'M_NOT_FOUND') throw error
}

/** An `@room` is an ordinary message at « All messages », silent otherwise. */
const suppressActions = (level: NotificationLevel): PushRuleAction[] =>
  level === 'all'
    ? [
        PushRuleActionName.Notify,
        { set_tweak: TweakName.Sound, value: 'default' }
      ]
    : []

/**
 * The last user-defined override rule: the server puts a new rule first
 * (highest priority), which would beat « Mobile off » and muted threads;
 * `after` it, the rule comes last among the user's.
 */
function lastUserOverride(
  client: MatrixClient,
  ruleId: string
): string | undefined {
  const rules = client
    .getAccountData(EventType.PushRules)
    ?.getContent<IPushRules>()
  const ids = (rules?.global.override ?? [])
    .map(rule => rule.rule_id)
    .filter(id => !id.startsWith('.') && id !== ruleId)
  return ids.at(-1)
}

/**
 * « Suppress @room » of a room: an override rule on the `@room` of the
 * room, `app.twake.chat.suppress_room_mention.<roomId>`, its actions
 * following the level of the room; off: the rule deleted.
 */
export async function writeSuppressRoomMention(
  client: MatrixClient,
  roomId: string,
  isOn: boolean,
  level: NotificationLevel
): Promise<void> {
  const ruleId = `${SUPPRESS_ROOM_MENTION_RULE_PREFIX}${roomId}`
  if (!isOn) {
    await client
      .deletePushRule('global', PushRuleKind.Override, ruleId)
      .catch(unlessNotFound)
    return
  }
  const after = lastUserOverride(client, ruleId)
  await client.http.authedRequest(
    Method.Put,
    `/pushrules/global/override/${encodeURIComponent(ruleId)}`,
    after ? { after } : undefined,
    {
      actions: suppressActions(level),
      conditions: [
        { kind: ConditionKind.EventMatch, key: 'room_id', pattern: roomId },
        {
          kind: ConditionKind.EventPropertyIs,
          key: 'content.m\\.mentions.room',
          value: true
        }
      ]
    }
  )
  await client.setPushRuleEnabled('global', PushRuleKind.Override, ruleId, true)
}

/** The « Suppress @room » rule, when there is one, follows the level. */
export async function followSuppressLevel(
  client: MatrixClient,
  rules: IPushRules | undefined,
  roomId: string,
  level: NotificationLevel
): Promise<void> {
  const ruleId = `${SUPPRESS_ROOM_MENTION_RULE_PREFIX}${roomId}`
  if (!rules?.global.override?.some(rule => rule.rule_id === ruleId)) return
  await client.setPushRuleActions(
    'global',
    PushRuleKind.Override,
    ruleId,
    suppressActions(level)
  )
}

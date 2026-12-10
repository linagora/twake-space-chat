import {
  ClientEvent,
  ConditionKind,
  EventType,
  PushRuleActionName,
  PushRuleKind,
  TweakName,
  type IPushRules,
  type MatrixClient,
  type MatrixEvent,
  type PushRuleAction
} from 'matrix-js-sdk'

import { type RoomRequestError } from '@/application/ports/ChatRepository'
import { type NotificationRules } from '@/application/ports/NotificationRules'
import {
  ASSISTANT_REQUEST_RULE,
  CALL_QUIET_LEGACY_RULE,
  CALL_QUIET_RULE,
  CALL_RING_LEGACY_RULE,
  CALL_RING_RULE,
  PUSH_OFF_RULE_PREFIX
} from '@/domain/extensions'
import {
  type NotificationLevel,
  type NotificationSettings
} from '@/domain/notifications'
import { type Result } from '@/domain/result'

import { ASSISTANT_REQUEST_TYPE } from './assistantConsent'
import { MASTER_RULE_ID } from './pushActionsWithoutMaster'
import {
  DIRECT_RULES,
  EVENT_RULES,
  type EventSwitch,
  GROUP_RULES,
  readNotificationLevel,
  readNotificationSettings
} from './roomFlags'
import {
  followSuppressLevel,
  unlessNotFound,
  writeSuppressRoomMention
} from './suppressRoomMentionRule'

const PUSH_RULES_TYPE: string = EventType.PushRules

/**
 * Mobile off: the push-off rule of the room, written and enabled. Written
 * again over a rule another client disabled, the server keeps it disabled:
 * it is enabled every time, the local copy of the rules may be stale.
 */
async function addPushOffRule(
  client: MatrixClient,
  ruleId: string,
  roomId: string
): Promise<void> {
  await client.addPushRule('global', PushRuleKind.Override, ruleId, {
    actions: [],
    conditions: [
      { kind: ConditionKind.EventMatch, key: 'room_id', pattern: roomId },
      { kind: ConditionKind.EventMatch, key: 'type', pattern: 'm.room.*' }
    ]
  })
  await client.setPushRuleEnabled('global', PushRuleKind.Override, ruleId, true)
}

/** The push rules of the user: the level of a room, the account settings. */
export class MatrixNotificationSettings implements NotificationRules {
  readonly #client: MatrixClient

  constructor(client: MatrixClient) {
    this.#client = client
  }

  /** The push rules of the user, as sliding sync brings them. */
  pushRules(): unknown {
    return this.#client.getAccountData(EventType.PushRules)?.getContent()
  }

  /**
   * Writes the rules of the level through the push rules API: the client
   * never loads them (loaded at start, they broke device verification,
   * DECISION.md); the new rules come back with the sync.
   */
  async saveNotificationLevel(
    roomId: string,
    level: NotificationLevel
  ): Promise<Result<RoomRequestError>> {
    if (!this.#client.getRoom(roomId)) {
      return { ok: false, error: 'room_not_found' }
    }
    const remove = (kind: PushRuleKind): Promise<unknown> =>
      this.#client.deletePushRule('global', kind, roomId).catch(unlessNotFound)
    try {
      // Both deletes in parallel; a write only after them
      await Promise.all([
        remove(PushRuleKind.Override),
        remove(PushRuleKind.RoomSpecific)
      ])
      if (level === 'none') {
        await this.#client.addPushRule(
          'global',
          PushRuleKind.Override,
          roomId,
          {
            actions: [],
            conditions: [
              {
                kind: ConditionKind.EventMatch,
                key: 'room_id',
                pattern: roomId
              }
            ]
          }
        )
      }
      if (level === 'mentions') {
        await this.#client.addPushRule(
          'global',
          PushRuleKind.RoomSpecific,
          roomId,
          { actions: [] }
        )
      }
      await followSuppressLevel(
        this.#client,
        this.pushRules() as IPushRules | undefined,
        roomId,
        level
      )
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    return { ok: true }
  }

  /**
   * « Suppress @room » of a room: its rule, following the level of the room;
   * off: the rule deleted.
   */
  async saveSuppressRoomMention(
    roomId: string,
    isOn: boolean
  ): Promise<Result<RoomRequestError>> {
    try {
      await writeSuppressRoomMention(
        this.#client,
        roomId,
        isOn,
        readNotificationLevel(this.pushRules(), roomId)
      )
      // eslint-disable-next-line no-restricted-syntax -- expected: the refusal is the result, `request_failed`
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    return { ok: true }
  }

  /**
   * « Mobile notifications » of a room. Off: an override rule with no action
   * on the messages of the room (`m.room.*`: the ring of a call still
   * pushes), `app.twake.chat.push_off.<roomId>`, so that the server pushes
   * nothing for them; on: that rule deleted. It is never the rule of the
   * level (named by the room id), which stays as it is.
   */
  async saveMobilePush(
    roomId: string,
    isOn: boolean
  ): Promise<Result<RoomRequestError>> {
    const ruleId = `${PUSH_OFF_RULE_PREFIX}${roomId}`
    try {
      if (isOn) {
        // Already gone (another device): on, as asked
        await this.#client
          .deletePushRule('global', PushRuleKind.Override, ruleId)
          .catch(unlessNotFound)
      } else {
        await addPushOffRule(this.#client, ruleId, roomId)
      }
      // eslint-disable-next-line no-restricted-syntax -- expected: the refusal is the result, `request_failed`
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    return { ok: true }
  }

  fetchDoNotDisturb(): Promise<boolean> {
    return Promise.resolve(this.#isDoNotDisturb())
  }

  async saveDoNotDisturb(isOn: boolean): Promise<Result<RoomRequestError>> {
    try {
      await this.#client.setPushRuleEnabled(
        'global',
        PushRuleKind.Override,
        MASTER_RULE_ID,
        isOn
      )
      // eslint-disable-next-line no-restricted-syntax -- expected: the refusal is the result, `request_failed`
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    return { ok: true }
  }

  subscribeDoNotDisturb(listener: (isOn: boolean) => void): () => void {
    const onData = (event: MatrixEvent): void => {
      if (event.getType() === PUSH_RULES_TYPE) {
        listener(this.#isDoNotDisturb())
      }
    }
    this.#client.on(ClientEvent.AccountData, onData)
    return () => this.#client.off(ClientEvent.AccountData, onData)
  }

  #isDoNotDisturb(): boolean {
    const rules = this.pushRules() as IPushRules | undefined
    return (
      rules?.global.override?.find(rule => rule.rule_id === MASTER_RULE_ID)
        ?.enabled === true
    )
  }

  fetchNotificationSettings(): Promise<NotificationSettings> {
    return Promise.resolve(readNotificationSettings(this.pushRules()))
  }

  async saveNotificationSettings(
    settings: NotificationSettings
  ): Promise<Result<RoomRequestError>> {
    const actionsFor = (level: 'all' | 'mentions'): PushRuleAction[] =>
      level === 'all'
        ? [
            PushRuleActionName.Notify,
            { set_tweak: TweakName.Sound, value: 'default' }
          ]
        : []
    try {
      for (const ruleId of DIRECT_RULES) {
        await this.#client.setPushRuleActions(
          'global',
          PushRuleKind.Underride,
          ruleId,
          actionsFor(settings.directMessages)
        )
      }
      for (const ruleId of GROUP_RULES) {
        await this.#client.setPushRuleActions(
          'global',
          PushRuleKind.Underride,
          ruleId,
          actionsFor(settings.groups)
        )
      }
      // Only the switches that changed; a rule the server lacks is skipped
      const before = readNotificationSettings(this.pushRules())
      for (const key of Object.keys(EVENT_RULES) as EventSwitch[]) {
        if (settings[key] === before[key]) continue
        for (const { kind, id } of EVENT_RULES[key]) {
          await this.#client
            .setPushRuleActions(
              'global',
              kind === 'content'
                ? PushRuleKind.ContentSpecific
                : PushRuleKind.Override,
              id,
              settings[key]
                ? [
                    ...actionsFor('all'),
                    ...(key === 'mentionsOfMe'
                      ? [{ set_tweak: TweakName.Highlight } as PushRuleAction]
                      : [])
                  ]
                : []
            )
            .catch(unlessNotFound)
        }
      }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    return { ok: true }
  }

  /**
   * Synapse has no rule for the ring of MSC4075: only `.m.rule.is_room_mention`
   * matches it, for a caller with the power to mention the room. An underride
   * rule rings whoever calls, after the rules of the rooms: a room at
   * « mentions » or « nothing » stays silent. An encrypted ring is told by
   * `.m.rule.encrypted`, as a message.
   */
  async saveCallRingRule(): Promise<void> {
    const rules = this.pushRules() as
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
      await this.#client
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
        .catch(() => undefined)
    }
  }

  /**
   * A request to bring an assistant in is a state event: no default rule
   * tells it (`.m.rule.message` wants `m.room.message`). An underride rule
   * pushes it to the other members, after the rules of the rooms, so that a
   * muted room stays silent; Synapse never pushes a user their own event.
   */
  async saveAssistantRequestRule(): Promise<void> {
    const rules = this.pushRules() as
      { global?: { underride?: { rule_id: string }[] } } | undefined
    if (
      rules?.global?.underride?.some(
        rule => rule.rule_id === ASSISTANT_REQUEST_RULE
      )
    )
      return
    await this.#client
      .addPushRule('global', PushRuleKind.Underride, ASSISTANT_REQUEST_RULE, {
        actions: [PushRuleActionName.Notify],
        conditions: [
          {
            kind: ConditionKind.EventMatch,
            key: 'type',
            pattern: ASSISTANT_REQUEST_TYPE
          },
          {
            kind: ConditionKind.EventPropertyIs,
            key: 'content.requested',
            value: true
          }
        ]
      })
      .catch(() => undefined)
  }
}

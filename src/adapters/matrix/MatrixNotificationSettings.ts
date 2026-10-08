import {
  ConditionKind,
  EventType,
  PushRuleActionName,
  PushRuleKind,
  TweakName,
  type MatrixClient,
  type PushRuleAction
} from 'matrix-js-sdk'

import { type RoomRequestError } from '@/application/ports/ChatRepository'
import { type NotificationRules } from '@/application/ports/NotificationRules'
import {
  type NotificationLevel,
  type NotificationSettings
} from '@/domain/notifications'
import { type Result } from '@/domain/result'

import {
  DIRECT_RULES,
  EVENT_RULES,
  type EventSwitch,
  GROUP_RULES,
  readNotificationSettings
} from './roomFlags'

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
      // Absent: nothing to remove
      this.#client.deletePushRule('global', kind, roomId).catch(() => undefined)
    try {
      await remove(PushRuleKind.Override)
      await remove(PushRuleKind.RoomSpecific)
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
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    return { ok: true }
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
            .catch((error: unknown) => {
              if ((error as { errcode?: string }).errcode !== 'M_NOT_FOUND') {
                throw error
              }
            })
        }
      }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    return { ok: true }
  }
}

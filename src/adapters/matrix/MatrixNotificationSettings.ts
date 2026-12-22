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
import { ignoreExpected } from '@/domain/expected'
import {
  ASSISTANT_REQUEST_RULE,
  PUSH_OFF_RULE_PREFIX
} from '@/domain/extensions'
import {
  type NotificationLevel,
  type NotificationSettings
} from '@/domain/notifications'
import { type Result } from '@/domain/result'

import { ASSISTANT_REQUEST_TYPE } from './assistantConsent'
import { saveCallPushRules } from './callPushRules'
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

export class MatrixNotificationSettings implements NotificationRules {
  readonly #client: MatrixClient

  constructor(client: MatrixClient) {
    this.#client = client
  }

  pushRules(): unknown {
    return this.#client.getAccountData(EventType.PushRules)?.getContent()
  }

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
    } catch (error) {
      ignoreExpected(error, 'the refusal is the result, `request_failed`')
      return { ok: false, error: 'request_failed' }
    }
    return { ok: true }
  }

  async saveMobilePush(
    roomId: string,
    isOn: boolean
  ): Promise<Result<RoomRequestError>> {
    const ruleId = `${PUSH_OFF_RULE_PREFIX}${roomId}`
    try {
      if (isOn) {
        await this.#client
          .deletePushRule('global', PushRuleKind.Override, ruleId)
          .catch(unlessNotFound)
      } else {
        await addPushOffRule(this.#client, ruleId, roomId)
      }
    } catch (error) {
      ignoreExpected(error, 'the refusal is the result, `request_failed`')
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
    } catch (error) {
      ignoreExpected(error, 'the refusal is the result, `request_failed`')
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

  saveCallRingRule(): Promise<void> {
    return saveCallPushRules(this.#client, this.pushRules())
  }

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

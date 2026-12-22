import { type MatrixClient, type MatrixEvent } from 'matrix-js-sdk'
import {
  type IActionsObject,
  PushProcessor
} from 'matrix-js-sdk/lib/pushprocessor'

import { PUSH_OFF_RULE_PREFIX } from '@/domain/extensions'

export const MASTER_RULE_ID = '.m.rule.master'

const isPushOnly = (ruleId: string): boolean =>
  ruleId === MASTER_RULE_ID || ruleId.startsWith(PUSH_OFF_RULE_PREFIX)

export function pushActionsWithoutMaster(
  client: MatrixClient,
  event: MatrixEvent
): IActionsObject {
  const override = client.pushRules?.global.override ?? []
  const pushOffId = `${PUSH_OFF_RULE_PREFIX}${event.getRoomId() ?? ''}`
  const applies = override.some(
    rule =>
      rule.enabled &&
      (rule.rule_id === MASTER_RULE_ID || rule.rule_id === pushOffId)
  )
  return applies ? actionsWithout(client, event) : keptActions(client, event)
}

function keptActions(client: MatrixClient, event: MatrixEvent): IActionsObject {
  const kept = event.getPushDetails().rule?.rule_id
  if (kept !== undefined && isPushOnly(kept)) {
    client.getPushActionsForEvent(event, true)
  }
  return { notify: false, tweaks: {}, ...client.getPushActionsForEvent(event) }
}

function actionsWithout(
  client: MatrixClient,
  event: MatrixEvent
): IActionsObject {
  const global = client.pushRules?.global
  const rules = {
    global: {
      ...global,
      override: (global?.override ?? []).filter(
        rule => !isPushOnly(rule.rule_id)
      )
    }
  }
  const view = Object.create(client, {
    pushRules: { value: rules }
  }) as MatrixClient
  const actions: Partial<IActionsObject> = new PushProcessor(
    view
  ).actionsForEvent(event)
  return { notify: false, tweaks: {}, ...actions }
}

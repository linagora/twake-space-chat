import { type MatrixClient, type MatrixEvent } from 'matrix-js-sdk'
import {
  type IActionsObject,
  PushProcessor
} from 'matrix-js-sdk/lib/pushprocessor'

import { PUSH_OFF_RULE_PREFIX } from '@/domain/extensions'

/** « Do not disturb » is the master rule of the account (spec, push rules). */
export const MASTER_RULE_ID = '.m.rule.master'

/**
 * The rules that only stop the server from pushing: « Do not disturb » (the
 * master rule, D652) and « Mobile notifications » off of a room
 * (`app.twake.chat.push_off.<roomId>`). In the app a mention, a missed call
 * stay what they are.
 */
const isPushOnly = (ruleId: string): boolean =>
  ruleId === MASTER_RULE_ID || ruleId.startsWith(PUSH_OFF_RULE_PREFIX)

/**
 * The push actions of the event as if the rules that only stop the push
 * (`isPushOnly`) were not there. Not cached on the event.
 *
 * How it works: while none of them applies (master off, Mobile on for the
 * room of the event), the actions the client keeps for the event are taken
 * as they are. Otherwise the event is evaluated again, by a processor that
 * reads the rules without them.
 *
 * Used by: `isMention`, `missedCalls`.
 */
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

/** Fast path: the actions the client keeps for the event. */
function keptActions(client: MatrixClient, event: MatrixEvent): IActionsObject {
  // What an earlier evaluation kept under one of these rules is stale once
  // it is off (the SDK never clears it)
  const kept = event.getPushDetails().rule?.rule_id
  if (kept !== undefined && isPushOnly(kept)) {
    client.getPushActionsForEvent(event, true)
  }
  return { notify: false, tweaks: {}, ...client.getPushActionsForEvent(event) }
}

/** The event evaluated again, by a processor that reads the rules without them. */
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
  // The processor reads `pushRules` of its client alone
  const view = Object.create(client, {
    pushRules: { value: rules }
  }) as MatrixClient
  // No rule matching gives `{}`
  const actions: Partial<IActionsObject> = new PushProcessor(
    view
  ).actionsForEvent(event)
  return { notify: false, tweaks: {}, ...actions }
}

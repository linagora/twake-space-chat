import { type MatrixClient, type MatrixEvent } from 'matrix-js-sdk'
import {
  type IActionsObject,
  PushProcessor
} from 'matrix-js-sdk/lib/pushprocessor'

/** « Do not disturb » is the master rule of the account (spec, push rules). */
export const MASTER_RULE_ID = '.m.rule.master'

/**
 * The push actions of the event as if the master rule were off: while « Do
 * not disturb » is on, the server pushes nothing, but a mention and a missed
 * call stay what they are. Not cached on the event.
 */
export function pushActionsWithoutMaster(
  client: MatrixClient,
  event: MatrixEvent
): IActionsObject {
  const global = client.pushRules?.global
  const override = global?.override ?? []
  const masterOn = override.some(
    rule => rule.rule_id === MASTER_RULE_ID && rule.enabled
  )
  if (!masterOn) {
    // Fast path: the client's own cache. What an earlier evaluation kept
    // under the master rule is stale once it is off (the SDK never clears it)
    if (event.getPushDetails().rule?.rule_id === MASTER_RULE_ID) {
      client.getPushActionsForEvent(event, true)
    }
    const kept = client.getPushActionsForEvent(event)
    return { notify: false, tweaks: {}, ...kept }
  }
  const rules = {
    global: {
      ...global,
      override: override.filter(rule => rule.rule_id !== MASTER_RULE_ID)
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

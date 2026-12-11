import { type IntentFetch } from '@/application/ports/IntentFetch'

import { fetchOf, type WorkplaceStack } from './WorkplaceStack'

/**
 * The calls of an intent that Chat serves (the page `/intents`), made with
 * the token of the stack: signed in first, in a hidden frame, when the page
 * has no ID token of the Twake SSO yet (D892); never a new way to sign in.
 */
export function stackFetch(stack: WorkplaceStack): IntentFetch {
  return async (method, path, body) => {
    if (!stack.isSignedIn()) await stack.signIn()
    return fetchOf(await stack.sdk())(method, path, body)
  }
}

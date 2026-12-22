import { type IntentFetch } from '@/application/ports/IntentFetch'

import { fetchOf, type WorkplaceStack } from './WorkplaceStack'

export function stackFetch(stack: WorkplaceStack): IntentFetch {
  return async (method, path, body) => {
    if (!stack.isSignedIn()) await stack.signIn()
    return fetchOf(await stack.sdk())(method, path, body)
  }
}

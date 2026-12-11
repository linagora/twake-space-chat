import Intents from 'cozy-interapp'

import { type IntentFetch } from '@/application/ports/IntentFetch'
import { parseMailShare } from '@/domain/mailShare'

/**
 * Makes the service of the intent this page answers (cozy-interapp: it reads
 * the intent in the URL with `request` and tells Twake Mail it is ready) and
 * reads the e-mail it carries; `share` is null when that is not an e-mail of
 * the contract. Used by: createChatApp (`startIntentService` of ChatApp).
 */
export async function startIntentService(request: IntentFetch): Promise<{
  service: Awaited<ReturnType<Intents['createService']>>
  share: ReturnType<typeof parseMailShare>
}> {
  const service = await new Intents({ fetch: request }).createService()
  return { service, share: parseMailShare(service.getData()) }
}

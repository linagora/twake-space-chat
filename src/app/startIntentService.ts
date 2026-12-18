import Intents from 'cozy-interapp'

import { type IntentFetch } from '@/application/ports/IntentFetch'
import { parseMailShare } from '@/domain/mailShare'

export async function startIntentService(request: IntentFetch): Promise<{
  service: Awaited<ReturnType<Intents['createService']>>
  share: ReturnType<typeof parseMailShare>
}> {
  const service = await new Intents({ fetch: request }).createService()
  return { service, share: parseMailShare(service.getData()) }
}

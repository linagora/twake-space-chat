import { type OpenIdFetch } from '@/adapters/OpenIdFetch'
import { type WorkplaceStack } from '@/adapters/drive/WorkplaceStack'
import { SideServiceFeatures } from '@/adapters/sideService/SideServiceFeatures'
import { type TwakeServices } from '@/domain/twakeServices'

import { type AppConfig } from './config'

/**
 * Asked only when the Scribe would show otherwise and the well-known says
 * `scribe_plans`; else SCRIBE_ENABLED decides alone. A side service without
 * the route answers without CORS, which the browser cannot tell from an
 * outage: only the well-known can say the route is there.
 */
export function planAllowsScribe(
  {
    workplace,
    config,
    services
  }: {
    workplace: WorkplaceStack | null
    config: Pick<AppConfig, 'isScribeEnabled'>
    services: Pick<TwakeServices, 'sideServiceUrl' | 'scribePlans'>
  },
  sideServiceOpenId: OpenIdFetch
): Promise<boolean> {
  if (
    !workplace ||
    !config.isScribeEnabled ||
    !services.scribePlans ||
    !services.sideServiceUrl
  ) {
    return Promise.resolve(true)
  }
  return new SideServiceFeatures(
    services.sideServiceUrl,
    sideServiceOpenId
  ).isScribeOffered()
}

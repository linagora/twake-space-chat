import { type OpenIdFetch } from '@/adapters/OpenIdFetch'
import { type WorkplaceStack } from '@/adapters/drive/WorkplaceStack'
import { SideServiceFeatures } from '@/adapters/sideService/SideServiceFeatures'
import { type TwakeServices } from '@/domain/twakeServices'

import { type AppConfig } from './config'

/**
 * Asked only when the Scribe would show otherwise; without a side service,
 * SCRIBE_ENABLED decides alone.
 */
export function planAllowsScribe(
  {
    workplace,
    config,
    services
  }: {
    workplace: WorkplaceStack | null
    config: Pick<AppConfig, 'isScribeEnabled'>
    services: Pick<TwakeServices, 'sideServiceUrl'>
  },
  sideServiceOpenId: OpenIdFetch
): Promise<boolean> {
  if (!workplace || !config.isScribeEnabled || !services.sideServiceUrl) {
    return Promise.resolve(true)
  }
  return new SideServiceFeatures(
    services.sideServiceUrl,
    sideServiceOpenId
  ).isScribeOffered()
}

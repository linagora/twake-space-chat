import { type OpenIdFetch } from '@/adapters/OpenIdFetch'
import { type WorkplaceStack } from '@/adapters/drive/WorkplaceStack'
import { SideServiceFeatures } from '@/adapters/sideService/SideServiceFeatures'
import { type TwakeServices } from '@/domain/twakeServices'

import { type AppConfig } from './config'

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

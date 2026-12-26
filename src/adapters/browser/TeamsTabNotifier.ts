import { type BrowserPermission } from '@/domain/notifications'

import { BrowserNotifier } from './BrowserNotifier'

// Teams shows the notifications of the tab: the browser would show them twice
export class TeamsTabNotifier extends BrowserNotifier {
  override fetchPermission(): BrowserPermission {
    return 'unsupported'
  }

  override savePermissionRequest(): Promise<BrowserPermission> {
    return Promise.resolve('unsupported')
  }
}

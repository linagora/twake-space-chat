import { type MatrixClient } from 'matrix-js-sdk'

import { type ConsentStore } from '@/application/ports/ConsentStore'
import { ANALYTICS_CONSENT_TYPE } from '@/domain/extensions'

export class MatrixConsentStore implements ConsentStore {
  readonly #client: MatrixClient

  constructor(client: MatrixClient) {
    this.#client = client
  }

  read(): Promise<boolean | null> {
    const granted: unknown = this.#client
      .getAccountData(ANALYTICS_CONSENT_TYPE)
      ?.getContent().granted
    return Promise.resolve(typeof granted === 'boolean' ? granted : null)
  }

  async write(isGranted: boolean): Promise<void> {
    try {
      await this.#client.setAccountData(ANALYTICS_CONSENT_TYPE, {
        granted: isGranted,
        at: new Date().toISOString()
      })
    } catch {
      // The choice holds for this session; it is asked again next time
    }
  }
}

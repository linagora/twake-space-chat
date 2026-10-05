import { type MatrixClient } from 'matrix-js-sdk'

import { type ConsentStore } from '@/application/ports/ConsentStore'

/**
 * The analytics choice, in the account data of the user: it follows them
 * from device to device, and the server reads it before publishing (D26).
 */
export const ANALYTICS_CONSENT_TYPE = 'app.twake.chat.analytics_consent'

export class MatrixConsentStore implements ConsentStore {
  readonly #client: MatrixClient

  constructor(client: MatrixClient) {
    this.#client = client
  }

  read(): Promise<boolean | null> {
    const granted: unknown = this.#client
      .getAccountData(ANALYTICS_CONSENT_TYPE as never)
      ?.getContent().granted
    return Promise.resolve(typeof granted === 'boolean' ? granted : null)
  }

  async write(isGranted: boolean): Promise<void> {
    try {
      await this.#client.setAccountData(
        ANALYTICS_CONSENT_TYPE as never,
        {
          granted: isGranted,
          at: new Date().toISOString()
        } as never
      )
    } catch {
      // The choice holds for this session; it is asked again next time
    }
  }
}

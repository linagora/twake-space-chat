import { createClient } from 'matrix-js-sdk'

import { InMemoryDiagnostics } from '@/adapters/memory/InMemoryDiagnostics'
import { type DeviceVerification } from '@/domain/encryption'

import { startMatrixChat, type MatrixChat } from '../startMatrixChat'
import { startUser, waitFor, type ChatUser } from './chatUsers'

const HOMESERVER = 'http://127.0.0.1:8008'
const RUN = String(Date.now())

describe('the key backup of a device another one just verified, on a real Synapse', () => {
  let first: ChatUser
  let second: MatrixChat
  const diagnostics = new InMemoryDiagnostics()

  const phaseOf = async (
    read: () => Promise<DeviceVerification | null>,
    phase: DeviceVerification['phase']
  ): Promise<DeviceVerification> =>
    waitFor(async () => {
      const verification = await read()
      return verification?.phase === phase ? verification : null
    })
  const onFirst = (): Promise<DeviceVerification | null> =>
    first.app.encryption.verification.fetch()
  const onSecond = (): Promise<DeviceVerification | null> =>
    second.verification.fetchVerification()

  beforeAll(async () => {
    const username = `backupafterverify${RUN}`
    first = await startUser(username)
    const setUp = await first.app.encryption.setUpRecovery('pointer')
    if (!setUp.ok) throw new Error(setUp.error)
    const login = await createClient({ baseUrl: HOMESERVER }).loginRequest({
      type: 'm.login.password',
      identifier: { type: 'm.id.user', user: username },
      password: 'password'
    })
    second = await startMatrixChat(
      {
        homeserverUrl: HOMESERVER,
        userId: login.user_id,
        deviceId: login.device_id,
        accessToken: login.access_token
      },
      { useIndexedDB: false, diagnostics }
    )
  }, 120_000)

  afterAll(() => {
    first.chat.stop()
    second.stop()
  })

  it('reports no failed restore, and gets the backup key from the other device', async () => {
    await second.verification.saveVerificationRequest(null)
    await phaseOf(onFirst, 'incoming')
    await first.app.encryption.verification.accept('pointer')
    await phaseOf(onFirst, 'showing_qr')
    await first.app.encryption.verification.useEmojis('pointer')
    await phaseOf(onFirst, 'comparing')
    await phaseOf(onSecond, 'comparing')
    await Promise.all([
      first.app.encryption.verification.compare(true, 'pointer'),
      second.verification.saveEmojiComparison(true)
    ])
    await phaseOf(onSecond, 'done')

    const key = await waitFor(
      async () => await second.client.getCrypto()?.getSessionBackupPrivateKey()
    )

    expect(key).toBeInstanceOf(Uint8Array)
    expect(
      diagnostics.reports.filter(
        report => report.context.operation === 'restore-key-backup'
      )
    ).toEqual([])
  }, 90_000)
})

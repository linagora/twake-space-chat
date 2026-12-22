import { createInterface } from 'node:readline'

import {
  VerificationPhase,
  VerificationRequestEvent
} from '../../node_modules/matrix-js-sdk/lib/crypto-api/index.js'
import {
  ClientEvent,
  createClient
} from '../../node_modules/matrix-js-sdk/lib/index.js'

const homeserverUrl = 'http://127.0.0.1:8008'
const [browserDeviceId] = process.argv.slice(2)
if (!browserDeviceId) {
  console.log('FAILED no device id of the browser')
  process.exit(1)
}
const login = await (
  await fetch(`${homeserverUrl}/_matrix/client/v3/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      type: 'm.login.password',
      identifier: { type: 'm.id.user', user: 'alice' },
      password: 'password',
      initial_device_display_name: 'E2E phone'
    })
  })
).json()
const client = createClient({
  baseUrl: homeserverUrl,
  userId: login.user_id,
  deviceId: login.device_id,
  accessToken: login.access_token
})

try {
  await client.initRustCrypto({ useIndexedDB: false })
  const synced = new Promise(resolve => {
    client.once(ClientEvent.Sync, resolve)
  })
  await client.startClient()
  await synced
  const crypto = client.getCrypto()
  await crypto.getUserDeviceInfo([login.user_id], true)
  const request = await crypto.requestDeviceVerification(
    login.user_id,
    browserDeviceId
  )
  console.log('REQUESTED')
  request.on(VerificationRequestEvent.Change, () => {
    console.log(`PHASE ${String(request.phase)}`)
    if (request.phase === VerificationPhase.Ready) console.log('READY')
    if (request.phase === VerificationPhase.Cancelled) {
      console.log('FAILED cancelled')
      process.exit(1)
    }
  })
  createInterface({ input: process.stdin }).on('line', line => {
    if (!line.startsWith('QR ')) return
    const bytes = Uint8ClampedArray.from(
      Buffer.from(line.slice('QR '.length), 'base64')
    )
    request
      .scanQRCode(bytes)
      .then(verifier => {
        console.log('SCANNED')
        return verifier.verify()
      })
      .then(() => {
        console.log('DONE')
      })
      .catch(error => {
        console.log(`FAILED ${String(error)}`)
        process.exit(1)
      })
  })
} catch (error) {
  console.log(`FAILED ${String(error)}`)
  process.exit(1)
}

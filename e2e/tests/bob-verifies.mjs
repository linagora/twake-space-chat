import { createInterface } from 'node:readline'

import {
  CryptoEvent,
  VerificationPhase,
  VerificationRequestEvent,
  VerifierEvent
} from '../../node_modules/matrix-js-sdk/lib/crypto-api/index.js'
import {
  ClientEvent,
  createClient
} from '../../node_modules/matrix-js-sdk/lib/index.js'

const homeserverUrl = 'http://127.0.0.1:8008'
const login = await (
  await fetch(`${homeserverUrl}/_matrix/client/v3/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      type: 'm.login.password',
      identifier: { type: 'm.id.user', user: 'bob' },
      password: 'password',
      initial_device_display_name: 'E2E bob verifies'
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
  let sas = null
  client.on(CryptoEvent.VerificationRequestReceived, request => {
    if (request.otherUserId !== '@alice:localhost') return
    console.log('INCOMING')
    request.on(VerificationRequestEvent.Change, () => {
      console.log(`PHASE ${String(request.phase)}`)
      const verifier = request.verifier
      if (verifier && !verifier.hasBeenCancelled && !sas) {
        sas = 'waiting'
        verifier.once(VerifierEvent.ShowSas, callbacks => {
          sas = callbacks
          console.log(
            `SAS ${callbacks.sas.emoji.map(([symbol, name]) => symbol + name).join('')}`
          )
        })
        verifier.verify().catch(error => {
          console.log(`FAILED ${String(error)}`)
          process.exit(1)
        })
      }
      if (request.phase === VerificationPhase.Done) console.log('DONE')
      if (request.phase === VerificationPhase.Cancelled) {
        console.log('FAILED cancelled')
        process.exit(1)
      }
    })
    request.accept().catch(error => {
      console.log(`FAILED ${String(error)}`)
      process.exit(1)
    })
  })
  createInterface({ input: process.stdin }).on('line', line => {
    if (line === 'CONFIRM' && sas && sas !== 'waiting') void sas.confirm()
  })
  const synced = new Promise(resolve => {
    client.once(ClientEvent.Sync, resolve)
  })
  await client.startClient()
  await synced
  console.log('READY')
} catch (error) {
  console.log(`FAILED ${String(error)}`)
  process.exit(1)
}

import { createRequire } from 'node:module'
import { realpathSync } from 'node:fs'
import { join } from 'node:path'

// Need: sending an attachment in an encrypted room works. matrix-js-sdk
// initialises its own copy of the crypto wasm; the app encrypts attachments
// (matrixAttachments.ts) with the copy it imports. Two copies on disk means the
// app's one is never initialised: "was used before it was initialized".
const WASM = '@matrix-org/matrix-sdk-crypto-wasm'
const root = process.cwd()
const fromApp = createRequire(join(root, 'src/adapters/matrix/x.ts'))
const fromJsSdk = createRequire(
  join(root, 'node_modules/matrix-js-sdk/lib/rust-crypto/x.js')
)

describe('crypto wasm used to encrypt attachments', () => {
  it('is the very copy matrix-js-sdk initialises', () => {
    expect(realpathSync(fromApp.resolve(WASM))).toBe(
      realpathSync(fromJsSdk.resolve(WASM))
    )
  })
  // ponytail: no Attachment.encrypt check here, the node entry of the wasm
  // initialises itself on load; only the browser build shows the error (e2e).
})

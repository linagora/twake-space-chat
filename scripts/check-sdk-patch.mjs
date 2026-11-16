// Drift check of the matrix-js-sdk patch (DECISION.md D87, patches/README.md):
// the version of package.json, the installed one and the one of the patch file
// must be the same, and the patch must apply (patch-package is idempotent).
/* eslint-disable no-console -- a CI script reports on the console */
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'

const read = path => JSON.parse(readFileSync(path, 'utf8'))
const wanted = read('package.json').dependencies['matrix-js-sdk']
const installed = read('node_modules/matrix-js-sdk/package.json').version
const patched = readdirSync('patches')
  .map(name => /^matrix-js-sdk\+(.+)\.patch$/.exec(name)?.[1])
  .find(Boolean)

if (wanted !== installed || installed !== patched) {
  console.error(
    `matrix-js-sdk drift: package.json ${wanted}, installed ${installed}, patch ${patched}. ` +
      'Rebase the patch on the new version (patches/README.md) or drop it once PR 5613 is released.'
  )
  process.exit(1)
}
execFileSync('npx', ['patch-package', '--error-on-fail'], { stdio: 'inherit' })

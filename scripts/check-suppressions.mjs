// The baseline of eslint-suppressions.json may only shrink (#742): fails when
// its total count is higher than on the base branch. ESLint itself fails on an
// entry that no longer matches a violation; fix it with `eslint . --prune-suppressions`.
/* eslint-disable no-console -- a CI script reports on the console */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const FILE = 'eslint-suppressions.json'
const total = json =>
  Object.values(json)
    .flatMap(rules => Object.values(rules))
    .reduce((sum, { count }) => sum + count, 0)

const base = process.env.BASE_REF ?? 'origin/main'
let before = null
try {
  before = total(
    JSON.parse(
      execFileSync('git', ['show', `${base}:${FILE}`], { encoding: 'utf8' })
    )
  )
} catch {
  // ponytail: no file on the base branch yet, nothing to compare with
}
const after = total(JSON.parse(readFileSync(FILE, 'utf8')))
console.log(`eslint suppressions: ${after} (${base}: ${before})`)
if (before !== null && after > before) {
  console.error('The baseline grew: fix the new violations instead.')
  process.exit(1)
}

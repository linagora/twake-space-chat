// The baseline of eslint-suppressions.json may only shrink (#742): fails when
// the count of a rule already in it is higher than on the base branch. ESLint itself fails on an
// entry that no longer matches a violation; fix it with `eslint . --prune-suppressions`.
/* eslint-disable no-console -- a CI script reports on the console */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const FILE = 'eslint-suppressions.json'
// By rule: a rule new to the baseline brings its existing sites once, a rule
// already there may only shrink
const byRule = json => {
  const counts = {}
  for (const rules of Object.values(json))
    for (const [rule, { count }] of Object.entries(rules))
      counts[rule] = (counts[rule] ?? 0) + count
  return counts
}

const base = process.env.BASE_REF ?? 'origin/main'
let before = {}
try {
  before = byRule(
    JSON.parse(
      execFileSync('git', ['show', `${base}:${FILE}`], { encoding: 'utf8' })
    )
  )
} catch {
  // ponytail: no file on the base branch yet, nothing to compare with
}
const after = byRule(JSON.parse(readFileSync(FILE, 'utf8')))
const grown = Object.entries(after).filter(
  ([rule, count]) => rule in before && count > before[rule]
)
for (const [rule, count] of Object.entries(after))
  console.log(
    `eslint suppressions ${rule}: ${count} (${base}: ${before[rule] ?? 'new'})`
  )
if (grown.length > 0) {
  console.error('The baseline grew: fix the new violations instead.')
  process.exit(1)
}

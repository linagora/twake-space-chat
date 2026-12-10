import { readdirSync } from 'node:fs'
import { join } from 'node:path'

// D446: every fake of a port has a `<Fake>.contract.spec.ts`.
// Ratchet: this list may only shrink. Add a contract suite, then delete the line.
const WITHOUT_CONTRACT = [
  'InMemoryBotProvisioning',
  'InMemoryDirectory',
  'InMemoryMeetingScheduler',
  'InMemoryPresence',
  'InMemoryPush',
  'InMemoryRecoveryVault',
  'InMemoryTaskCreator'
]

const dir = join(__dirname, 'fakes')
const files = readdirSync(dir)
const fakes = files
  .filter(
    f => f.endsWith('.ts') && !f.endsWith('.spec.ts') && f !== 'chatPorts.ts'
  )
  .map(f => f.replace(/\.ts$/, ''))
const hasContract = (fake: string): boolean =>
  files.includes(`${fake}.contract.spec.ts`)

describe('contract suites of the fakes (D446)', () => {
  it('gives every fake a contract suite, but the frozen ones', () => {
    const missing = fakes.filter(
      f => !hasContract(f) && !WITHOUT_CONTRACT.includes(f)
    )
    expect(missing).toEqual([])
  })

  it('keeps the frozen list honest: each listed fake exists and still has no contract suite', () => {
    const stale = WITHOUT_CONTRACT.filter(
      f => !fakes.includes(f) || hasContract(f)
    )
    expect(stale).toEqual([])
  })
})

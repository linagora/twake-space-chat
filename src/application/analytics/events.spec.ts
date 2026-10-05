import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// docs/analytics.md is the contract ToM checks the events against
// (twake-react-app §12): every event of the catalogue is in it
const read = (path: string): string =>
  readFileSync(join(__dirname, path), 'utf8')

describe('the analytics catalogue', () => {
  const catalogue = read('events.ts')
  const docs = read('../../../docs/analytics.md')
  const names = [...catalogue.matchAll(/name: '([a-z_]+)'/g)].map(
    match => match[1] ?? ''
  )

  it('is documented event by event in docs/analytics.md', () => {
    const missing = names.filter(name => !docs.includes(`\`${name}\``))

    expect(names.length).toBeGreaterThan(50)
    expect(missing).toEqual([])
  })
})

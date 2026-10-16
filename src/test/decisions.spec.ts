import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// DECISION.md is reviewed day by day (D198): every heading carries its date
describe('DECISION.md', () => {
  const headings = readFileSync(join(__dirname, '../../DECISION.md'), 'utf8')
    .split('\n')
    .filter(line => /^#{2,3} /.test(line))

  it('dates every ## and ### heading', () => {
    const undated = headings.filter(line => !/\d{4}-\d{2}-\d{2}/.test(line))

    expect(headings.length).toBeGreaterThan(100)
    expect(undated).toEqual([])
  })
})

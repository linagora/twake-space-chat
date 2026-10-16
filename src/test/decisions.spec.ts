import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// DECISION.md is reviewed day by day (D198): every heading carries its date
// in its parentheses, a real day of the calendar
const isDay = (day: string): boolean =>
  !Number.isNaN(Date.parse(day)) && new Date(day).toISOString().startsWith(day)

const datesIn = (heading: string): string[] =>
  (heading.match(/\([^()]*\)/g) ?? []).flatMap(
    group => group.match(/\d{4}-\d{2}-\d{2}/g) ?? []
  )

describe('DECISION.md', () => {
  const headings = readFileSync(join(__dirname, '../../DECISION.md'), 'utf8')
    .split('\n')
    .filter(line => /^#{2,3} /.test(line))

  it('dates every ## and ### heading in its parentheses', () => {
    const undated = headings.filter(heading => {
      const dates = datesIn(heading)
      return dates.length === 0 || !dates.every(isDay)
    })

    expect(headings.length).toBeGreaterThan(100)
    expect(undated).toEqual([])
  })

  it('refuses a date outside the parentheses or off the calendar', () => {
    expect(datesIn('## D2. Target 2026-09-09 (proposed)')).toEqual([])
    expect(isDay('2026-02-30')).toBe(false)
    expect(isDay('2026-02-28')).toBe(true)
  })
})

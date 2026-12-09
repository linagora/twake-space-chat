import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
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
})

// Code, tests and docs cite decisions by number (D418, D2a): a number must
// always lead somewhere, in the log or in its archive
const root = join(__dirname, '../..')
const logFile = 'DECISION.md'
const archiveFile = 'docs/decisions-archive.md'
const maxLogBytes = 400_000

const headingNumbers = (file: string): Set<string> =>
  existsSync(join(root, file))
    ? new Set(
        [
          ...readFileSync(join(root, file), 'utf8').matchAll(
            /^#{2,3} (D\d{1,3}[a-z]?)\b/gm
          )
        ].flatMap(match => match[1] ?? [])
      )
    : new Set()

const isBinary = (text: string): boolean => text.includes('\0')

const citationsByNumber = (): Map<string, string[]> => {
  const skipped = new Set([logFile, archiveFile, 'package-lock.json'])
  const files = execFileSync('git', ['ls-files'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024
  })
    .split('\n')
    .filter(file => file !== '' && !skipped.has(file))
  const cited = new Map<string, string[]>()
  for (const file of files) {
    const text = readFileSync(join(root, file), 'latin1')
    if (isBinary(text)) continue
    for (const [number] of text.matchAll(/\bD\d{1,3}[a-z]?\b/g)) {
      cited.set(number, [...(cited.get(number) ?? []), file])
    }
  }
  return cited
}

describe('decisions cited in the repository', () => {
  it('each one has a heading in DECISION.md or in the archive', () => {
    const known = new Set([
      ...headingNumbers(logFile),
      ...headingNumbers(archiveFile)
    ])
    const missing = [...citationsByNumber()]
      .filter(
        ([number]) =>
          !known.has(number) && !known.has(number.replace(/[a-z]$/, ''))
      )
      .map(([number, files]) => `${number} (${files[0] ?? ''})`)

    expect(missing).toEqual([])
  })
})

describe('DECISION.md size', () => {
  it('stays under its budget: only the rules for later changes stay in it', () => {
    const bytes = statSync(join(root, logFile)).size
    const advice =
      bytes > maxLogBytes
        ? `DECISION.md is ${String(bytes)} bytes, the budget is ${String(maxLogBytes)}. ` +
          `Move the entries that are no rule for later changes to ${archiveFile}, ` +
          'with their number and text unchanged. Never raise the budget.'
        : ''

    expect(advice).toBe('')
  })
})

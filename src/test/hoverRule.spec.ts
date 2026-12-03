// Need of 2026-12-03 (Emil audit, touch, D634): a touch screen has no hover,
// so the browser fakes one that a tap leaves until the next tap elsewhere.
// Every hover of `src/ds/` goes through `src/ds/hover.ts`: under
// `[CAN_HOVER]`, or as the hover of a MUI button that resets itself under
// `[CANNOT_HOVER]`. A bare `'&:hover'` is refused by the linter, which is
// what this spec tries on small samples (the real tree is `npm run lint`).
// The deliberate exceptions of the tree (PollCard, D634; AttachmentStrip)
// carry their own `eslint-disable` with the reason.
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

const HEAD = `import { Box } from '@linagora/twake-mui'

import { CAN_HOVER, CANNOT_HOVER } from '@/ds/hover'

export const Sample = () => (
  <Box
    sx={`

const SAMPLES: Record<string, string> = {
  bare: `${HEAD}{ '&:hover': { backgroundColor: 'red' } }} />\n)\n`,
  bareOnAChild: `${HEAD}{ '&:hover > .reveal': { opacity: 1 } }} />\n)\n`,
  bareNestedInAnotherSelector: `${HEAD}{ '& .row': { '&:hover': { color: 'red' } } }} />\n)\n`,
  underCanHover: `${HEAD}{ [CAN_HOVER]: { '&:hover': { backgroundColor: 'red' } } }} />\n)\n`,
  childUnderCanHover: `${HEAD}{ [CAN_HOVER]: { '&:hover > .reveal': { opacity: 1 } } }} />\n)\n`,
  resetUnderCannotHover: `${HEAD}{
      backgroundColor: 'blue',
      '&:hover': {
        backgroundColor: 'red',
        [CANNOT_HOVER]: { backgroundColor: 'blue' }
      }
    }} />\n)\n`,
  noHoverAtAll: `${HEAD}{ '&:active': { backgroundColor: 'red' } }} />\n)\n`
}

interface Reported {
  fatal: boolean
  hover: string[]
}

/** What ESLint of the repo says about each sample, as a file of `src/ds/`. */
function lintSamples(): Record<string, Reported> {
  const script = `
    import { ESLint } from 'eslint'
    const samples = JSON.parse(process.env.SAMPLES)
    const eslint = new ESLint({ cwd: process.cwd() })
    const out = {}
    for (const [name, text] of Object.entries(samples)) {
      const [result] = await eslint.lintText(text, {
        filePath: 'src/ds/Sample/Sample.tsx'
      })
      out[name] = {
        fatal: result.messages.some(m => m.fatal),
        hover: result.messages
          .filter(m => m.severity === 2 && /hover/i.test(m.message))
          .map(m => m.message)
      }
    }
    console.log(JSON.stringify(out))
  `
  const run = spawnSync('node', ['--input-type=module', '-e', script], {
    cwd: join(__dirname, '../..'),
    env: { ...process.env, SAMPLES: JSON.stringify(SAMPLES) },
    encoding: 'utf8',
    maxBuffer: 10_000_000
  })
  if (run.status !== 0) throw new Error(run.stderr)
  return JSON.parse(run.stdout.trim().split('\n').at(-1) ?? '{}') as Record<
    string,
    Reported
  >
}

describe('the lint rule on a bare hover in src/ds/', () => {
  let reported: Record<string, Reported>
  beforeAll(() => {
    reported = lintSamples()
  }, 180_000)

  it('reads every sample', () => {
    expect(Object.keys(reported).sort()).toEqual(Object.keys(SAMPLES).sort())
    expect(Object.values(reported).some(r => r.fatal)).toBe(false)
  })

  it.each(['bare', 'bareOnAChild', 'bareNestedInAnotherSelector'])(
    'refuses %s',
    name => {
      expect(reported[name]?.hover.length).toBeGreaterThan(0)
    }
  )

  it.each([
    'underCanHover',
    'childUnderCanHover',
    'resetUnderCannotHover',
    'noHoverAtAll'
  ])('lets %s through', name => {
    expect(reported[name]?.hover).toEqual([])
  })
})

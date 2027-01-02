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

function lintSamples(): Record<string, Reported> {
  // CommonJS with import(): the worker of Rslint inherits the flags of node,
  // and refuses --input-type
  const script = `(async () => {
    const { Rslint } = await import('@rslint/core')
    const samples = JSON.parse(process.env.SAMPLES)
    const rslint = new Rslint({ cwd: process.cwd() })
    const out = {}
    for (const [name, text] of Object.entries(samples)) {
      const [result] = await rslint.lintText(text, {
        filePath: 'src/ds/Sample/Sample.tsx'
      })
      out[name] = {
        fatal: result.messages.some(m => m.ruleId?.startsWith('TypeScript(')),
        hover: result.messages
          .filter(m => m.severity === 2 && /hover/i.test(m.message))
          .map(m => m.message)
      }
    }
    await rslint.close()
    console.log(JSON.stringify(out))
  })()`
  const run = spawnSync('node', ['-e', script], {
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

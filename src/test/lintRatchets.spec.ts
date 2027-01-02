// The lint rules that Rslint runs for ESLint: spaced-comment as ESLint reported
// it, and no-undef on every JavaScript extension.
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

const COMMENTS = [
  '//bad',
  '//*bad',
  '// ok',
  '//* ok',
  '//',
  '//*',
  '/*bad*/',
  '/**bad*/',
  '/** ok */',
  '/**\n * ok\n */',
  '/***/',
  '/****/',
  '/*** banner ***/',
  '/* ok */',
  '/*\nok */',
  '//\tok'
]

const SAMPLES: Record<string, { filePath: string; text: string }> = {
  comments: {
    filePath: 'src/test/sample.js',
    text: COMMENTS.join('\n') + '\n'
  },
  cjs: { filePath: 'src/test/sample.cjs', text: 'module.exports = missing\n' },
  mjs: { filePath: 'scripts/sample.mjs', text: 'export default missing\n' },
  js: { filePath: 'public/sample.js', text: 'self.value = missing\n' }
}

interface Reported {
  rule: string
  line: number
}

function lintSamples(): Record<string, Reported[]> {
  // CommonJS with import(): the worker of Rslint inherits the flags of node,
  // and refuses --input-type
  const script = `(async () => {
    const { Rslint } = await import('@rslint/core')
    const samples = JSON.parse(process.env.SAMPLES)
    const rslint = new Rslint({ cwd: process.cwd() })
    const out = {}
    for (const [name, { filePath, text }] of Object.entries(samples)) {
      const [result] = await rslint.lintText(text, { filePath })
      out[name] = result.messages.map(m => ({ rule: m.ruleId, line: m.line }))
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
    Reported[]
  >
}

describe('the lint rules Rslint runs for ESLint', () => {
  let reported: Record<string, Reported[]>
  beforeAll(() => {
    reported = lintSamples()
  }, 180_000)

  it('refuses the comments ESLint refused, and only them', () => {
    const refused = reported.comments
      ?.filter(m => m.rule === 'ratchets/spaced-comment')
      .map(m => m.line)
    const lineOf = (comment: string): number =>
      1 +
      COMMENTS.slice(0, COMMENTS.indexOf(comment)).reduce(
        (lines, c) => lines + c.split('\n').length,
        0
      )
    expect(refused).toEqual(
      ['//bad', '//*bad', '/*bad*/', '/**bad*/', '/*** banner ***/'].map(lineOf)
    )
  })

  it.each(['cjs', 'mjs', 'js'])('refuses an undefined name in .%s', name => {
    expect(reported[name]?.map(m => m.rule)).toContain('no-undef')
  })
})

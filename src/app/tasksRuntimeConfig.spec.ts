// TWAKE_TASKS_URL (ToM-Private#13), at the start of the container: the app
// reads it from /.env.js, and the Content-Security-Policy lets the page of
// Twake Tasks be framed, where the stack sends the intent « Create a task »:
// on the main page and, inside Twake Space, on /embed/ (as Calendar, D672).
// The script runs for real, its paths moved to a temporary folder.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = join(__dirname, '../..')

function start(env: Record<string, string>): {
  envJs: string
  frameSrc: (page: 'csp' | 'csp-embed') => string[]
  connectAndRest: string
} {
  const dir = mkdtempSync(join(tmpdir(), 'twake-env-'))
  try {
    const script = readFileSync(join(root, 'docker/40-twake-env.sh'), 'utf8')
      .replaceAll('/tmp/', `${dir}/`)
      .replaceAll('/usr/share/nginx/html', dir)
    writeFileSync(join(dir, 'env.sh'), script)
    execFileSync('sh', [join(dir, 'env.sh')], {
      env: { PATH: process.env.PATH, ...env },
      stdio: 'pipe'
    })
    const policy = (page: string): string =>
      readFileSync(join(dir, 'nginx', `${page}.conf`), 'utf8')
    const policies = { csp: policy('csp'), 'csp-embed': policy('csp-embed') }
    return {
      envJs: readFileSync(join(dir, 'env.js'), 'utf8'),
      frameSrc: page =>
        /frame-src ([^;]*);/.exec(policies[page])?.[1]?.split(/\s+/) ?? [],
      connectAndRest: Object.values(policies)
        .join('\n')
        .replace(/frame-src [^;]*;/g, '')
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const ORIGIN = 'https://tasks.twake.test'

describe('TWAKE_TASKS_URL at the start of the container', () => {
  it('is given to the app', () => {
    expect(start({ TWAKE_TASKS_URL: `${ORIGIN}/app` }).envJs).toContain(
      `window.TWAKE_TASKS_URL = "${ORIGIN}/app"`
    )
  })

  it.each(['csp', 'csp-embed'] as const)(
    'lets its origin be framed (%s)',
    page => {
      const { frameSrc } = start({ TWAKE_TASKS_URL: `${ORIGIN}/app` })

      expect(frameSrc(page)).toContain(ORIGIN)
    }
  )

  it('opens frame-src alone to it', () => {
    expect(start({ TWAKE_TASKS_URL: ORIGIN }).connectAndRest).not.toContain(
      ORIGIN
    )
  })

  it('adds nothing when unset', () => {
    const { envJs, frameSrc } = start({})

    expect(envJs).not.toContain('TWAKE_TASKS_URL')
    expect(frameSrc('csp').join(' ')).not.toContain('tasks.')
  })

  it('is served by the dev server too', () => {
    expect(readFileSync(join(root, 'rsbuild.config.ts'), 'utf8')).toContain(
      "'TWAKE_TASKS_URL'"
    )
  })
})

describe('TWAKE_DOCS_URL at the start of the container', () => {
  const DOCS = 'https://docs.twake.test'

  it('is given to the app', () => {
    expect(start({ TWAKE_DOCS_URL: DOCS }).envJs).toContain(
      `window.TWAKE_DOCS_URL = "${DOCS}"`
    )
  })

  it.each(['csp', 'csp-embed'] as const)(
    'lets its origin be framed (%s)',
    page => {
      expect(start({ TWAKE_DOCS_URL: `${DOCS}/app` }).frameSrc(page)).toContain(
        DOCS
      )
    }
  )

  it('adds nothing when unset', () => {
    const { envJs, frameSrc } = start({})

    expect(envJs).not.toContain('TWAKE_DOCS_URL')
    expect(frameSrc('csp').join(' ')).not.toContain('docs.')
  })

  it('is served by the dev server too', () => {
    expect(readFileSync(join(root, 'rsbuild.config.ts'), 'utf8')).toContain(
      "'TWAKE_DOCS_URL'"
    )
  })
})

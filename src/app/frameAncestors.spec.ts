// CSP_FRAME_ANCESTORS (D857): who may frame the app outside /embed/, such as
// the Chat app of a Twake Workplace. The script runs for real, its paths
// moved to a temporary folder.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = join(__dirname, '../..')

function frameAncestors(env: Record<string, string>): {
  main: string
  embed: string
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
    const read = (page: string): string =>
      /frame-ancestors ([^"]*)"/.exec(
        readFileSync(join(dir, 'nginx', `${page}.conf`), 'utf8')
      )?.[1] ?? ''
    return { main: read('csp'), embed: read('csp-embed') }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('who may frame the app', () => {
  it('is nobody outside /embed/ when CSP_FRAME_ANCESTORS is unset', () => {
    expect(frameAncestors({}).main).toBe("'none'")
  })

  it('is the origins of CSP_FRAME_ANCESTORS, /embed/ unchanged', () => {
    const policies = frameAncestors({
      CSP_FRAME_ANCESTORS: "'self' https://*.twake.test",
      TWAKE_SPACE_URL: 'https://space.twake.test'
    })

    expect(policies.main).toBe("'self' https://*.twake.test")
    expect(policies.embed).toBe("'self' https://space.twake.test")
  })

  it('refuses a value that would break the header', () => {
    expect(() =>
      frameAncestors({ CSP_FRAME_ANCESTORS: "'self'; script-src *" })
    ).toThrow()
  })
})

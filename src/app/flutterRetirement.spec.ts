// REMOVE_CHAT_FLUTTER (D858): while the Flutter client still serves under
// /web/ on the same host, the image answers its workers 404, which leaves them
// installed. The script runs for real, its paths moved to a temporary folder.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = join(__dirname, '../..')

function retirement(env: Record<string, string>): string {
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
    return readFileSync(join(dir, 'nginx', 'flutter-retirement.conf'), 'utf8')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('the workers that retire the Flutter client under /web/', () => {
  it('are served by default', () => {
    expect(retirement({}).trim()).toBe('')
    expect(retirement({ REMOVE_CHAT_FLUTTER: 'true' }).trim()).toBe('')
  })

  it('answer 404 with REMOVE_CHAT_FLUTTER false, both of them', () => {
    expect(retirement({ REMOVE_CHAT_FLUTTER: ' false' })).toContain(
      'location ~ ^/web/(flutter_service_worker|push_sw)\\.js$ { return 404; }'
    )
  })

  it('is read by the server, ahead of the routes of the app', () => {
    const conf = readFileSync(join(root, 'docker/nginx/default.conf'), 'utf8')

    expect(
      conf.indexOf('include /tmp/nginx/flutter-retirement.conf;')
    ).toBeLessThan(conf.indexOf('location / {'))
    expect(conf).toContain('include /tmp/nginx/flutter-retirement.conf;')
  })
})

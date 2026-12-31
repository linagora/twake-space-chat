import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = join(__dirname, '../..')

const PAGES = ['csp', 'csp-embed', 'csp-intents'] as const

type Page = (typeof PAGES)[number]

const TEAMS =
  'https://teams.microsoft.com https://*.teams.microsoft.com https://*.cloud.microsoft'

const APPS = {
  TWAKE_SPACE_URL: 'https://space.twake.test',
  TWAKE_MAIL_URL: 'https://mail.twake.test',
  TWAKE_CALENDAR_URL: 'https://calendar.twake.test'
}

function start(
  env: Record<string, string>,
  configJson = '{}'
): {
  envJs: string
  policies: Record<Page, string>
} {
  const dir = mkdtempSync(join(tmpdir(), 'twake-env-'))
  try {
    writeFileSync(join(dir, 'config.json'), configJson)
    const script = readFileSync(join(root, 'docker/40-twake-env.sh'), 'utf8')
      .replaceAll('/tmp/', `${dir}/`)
      .replaceAll('/usr/share/nginx/html', dir)
    writeFileSync(join(dir, 'env.sh'), script)
    execFileSync('sh', [join(dir, 'env.sh')], {
      env: { PATH: process.env.PATH, ...env },
      stdio: 'pipe'
    })
    const policy = (page: Page): string =>
      readFileSync(join(dir, 'nginx', `${page}.conf`), 'utf8')
    return {
      envJs: readFileSync(join(dir, 'env.js'), 'utf8'),
      policies: {
        csp: policy('csp'),
        'csp-embed': policy('csp-embed'),
        'csp-intents': policy('csp-intents')
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const ancestorsOf = (policy: string): string | undefined =>
  /frame-ancestors ([^";]*)"/.exec(policy)?.[1]

describe('the tab of Microsoft Teams at the start of the container (D967)', () => {
  it('leaves every page framed as before while it is off', () => {
    const { policies } = start(APPS)

    expect(ancestorsOf(policies.csp)).toBe("'none'")
    expect(ancestorsOf(policies['csp-embed'])).toBe(
      `'self' ${APPS.TWAKE_SPACE_URL}`
    )
    expect(ancestorsOf(policies['csp-intents'])).toBe(
      `'self' ${APPS.TWAKE_CALENDAR_URL} ${APPS.TWAKE_MAIL_URL} ${APPS.TWAKE_SPACE_URL}`
    )
    expect(start({ ...APPS, TEAMS_TAB_ENABLED: 'false' }).policies).toEqual(
      policies
    )
  })

  it('lets Teams frame every page once it is on, besides those who already may', () => {
    const { policies } = start({ ...APPS, TEAMS_TAB_ENABLED: 'true' })

    expect(ancestorsOf(policies.csp)).toBe(TEAMS)
    expect(ancestorsOf(policies['csp-embed'])).toBe(
      `'self' ${APPS.TWAKE_SPACE_URL} ${TEAMS}`
    )
    expect(ancestorsOf(policies['csp-intents'])).toBe(
      `'self' ${APPS.TWAKE_CALENDAR_URL} ${APPS.TWAKE_MAIL_URL} ${APPS.TWAKE_SPACE_URL} ${TEAMS}`
    )
  })

  it('opens nothing else to Teams', () => {
    const on = start({ ...APPS, TEAMS_TAB_ENABLED: 'true' }).policies
    const off = start(APPS).policies
    const rest = (policy: string): string =>
      policy.replace(/frame-ancestors [^";]*"/, '')

    PAGES.forEach(page => {
      expect(rest(on[page])).toBe(rest(off[page]))
    })
  })

  it('shows the images of any homeserver only when no setting names one (D968)', () => {
    const service = {
      TEAMS_TAB_ENABLED: 'true',
      TEAMS_NOTIFICATION_SERVICE_URL: 'https://teams.twake.test'
    }
    const everyTenant = start(service)
    PAGES.forEach(page => {
      expect(everyTenant.policies[page]).toMatch(/img-src [^;]*data: https: /)
      expect(everyTenant.policies[page]).toMatch(/media-src [^;]*blob: https:;/)
    })
    expect(everyTenant.envJs).not.toContain('HOMESERVER_ORIGIN')

    const hs = 'https://hs.test'
    ;[
      start({ ...service, HOMESERVER_URL: hs }),
      start(service, `{ "homeserver": "${hs}/" }`)
    ].forEach(({ envJs, policies }) => {
      PAGES.forEach(page => {
        expect(policies[page]).not.toMatch(/(img|media)-src [^;]*https:[ ;]/)
        expect(policies[page]).toContain(`media-src 'self' blob: ${hs};`)
      })
      expect(envJs).toContain(`window.HOMESERVER_ORIGIN = "${hs}"`)
    })
  })

  it('gives the app its settings, served by the dev server too', () => {
    const { envJs } = start({
      TEAMS_TAB_ENABLED: 'true',
      TEAMS_APP_IDS: '0000000a-0000 0000000b-0000',
      TEAMS_NOTIFICATION_SERVICE_URL: 'https://teams.twake.test'
    })
    const devServer = readFileSync(join(root, 'rsbuild.config.ts'), 'utf8')

    expect(envJs).toContain('window.TEAMS_TAB_ENABLED = "true"')
    expect(envJs).toContain(
      'window.TEAMS_APP_IDS = "0000000a-0000 0000000b-0000"'
    )
    expect(envJs).toContain(
      'window.TEAMS_NOTIFICATION_SERVICE_URL = "https://teams.twake.test"'
    )
    expect(devServer).toContain("'TEAMS_TAB_ENABLED'")
    expect(devServer).toContain("'TEAMS_APP_IDS'")
    expect(devServer).toContain("'TEAMS_NOTIFICATION_SERVICE_URL'")
    expect(start({}).envJs).not.toContain('TEAMS_')
  })
})

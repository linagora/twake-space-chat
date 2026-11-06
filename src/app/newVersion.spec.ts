import { CHECK_VERSION_EVENT, fetchServedBuild, isNewBuild } from './newVersion'

// A tab opened before a deployment runs the old build: it asks the server
// which build it serves now, and offers a reload when it is another one

const answering =
  (body: string, init: ResponseInit = {}): typeof fetch =>
  () =>
    Promise.resolve(new Response(body, init))

const json = (value: unknown, status = 200): typeof fetch =>
  answering(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' }
  })

describe('the build the server serves', () => {
  test('is the build named by /version.json', async () => {
    expect(await fetchServedBuild(json({ build: 'b-2026-11-06' }))).toBe(
      'b-2026-11-06'
    )
  })

  // A cached answer would hide the very deployment it looks for
  test('is asked past every cache', async () => {
    const fetchFn = jest.fn(json({ build: 'b2' }))

    await fetchServedBuild(fetchFn)

    expect(fetchFn).toHaveBeenCalledWith(
      '/version.json',
      expect.objectContaining({ cache: 'no-store' })
    )
  })

  test('is unknown when the server answers an error', async () => {
    expect(await fetchServedBuild(json({ build: 'b2' }, 404))).toBeNull()
    expect(await fetchServedBuild(json({ build: 'b2' }, 500))).toBeNull()
  })

  // The dev server answers index.html for any path
  test('is unknown when the answer is a page, not JSON', async () => {
    const page = answering('<!doctype html><html><body></body></html>', {
      status: 200,
      headers: { 'content-type': 'text/html' }
    })

    expect(await fetchServedBuild(page)).toBeNull()
  })

  test('is unknown when the answer names no build', async () => {
    expect(await fetchServedBuild(json({}))).toBeNull()
    expect(await fetchServedBuild(json({ build: '' }))).toBeNull()
    expect(await fetchServedBuild(json({ build: 3 }))).toBeNull()
    expect(await fetchServedBuild(json(null))).toBeNull()
  })

  test('is unknown when the network fails, and nothing throws', async () => {
    const offline: typeof fetch = () =>
      Promise.reject(new TypeError('Failed to fetch'))

    expect(await fetchServedBuild(offline)).toBeNull()
  })
})

describe('a new build', () => {
  test('is one the server serves that the tab does not run', () => {
    expect(isNewBuild('b1', 'b2')).toBe(true)
  })

  test('is not the one the tab runs', () => {
    expect(isNewBuild('b1', 'b1')).toBe(false)
  })

  test('is not an unknown or empty answer', () => {
    expect(isNewBuild('b1', null)).toBe(false)
    expect(isNewBuild('b1', '')).toBe(false)
  })
})

test('a check is asked for by a window event of its own name', () => {
  expect(CHECK_VERSION_EVENT).toBe('twake-chat:check-version')
})

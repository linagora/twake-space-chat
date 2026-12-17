import { afterEach, test } from '@e2e-dev/web'
import { credentials, expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import {
  aliceLoginToken,
  bobIsTheAssistant,
  openRoom,
  signIn,
  type Fixtures
} from './flows'
import {
  aliceBroadcastBobJoined,
  aliceReadsUpToLast,
  bobRoomAliceJoined,
  bobSays,
  createRoom,
  login,
  aliceTagsFavourite,
  putInSpace,
  putRoomState
} from './rooms'
import { FRAME, OVERLAY, SPACE_PAGE, spacePage } from './space'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const APP = process.env.E2E_APP_URL ?? 'http://127.0.0.1:3100'
const SSO_REDIRECT =
  /^http:\/\/127\.0\.0\.1:8008\/_matrix\/client\/v3\/login\/sso\/redirect[/?]/

declare global {
  interface Window {
    secondTab?: Window | null
    loginRequired: number
  }
}

const signedInAtSso =
  (token: string) =>
  (route: {
    request: { url: string }
    fulfill: (r: object) => Promise<void>
  }) => {
    const back = new URL(
      new URL(route.request.url).searchParams.get('redirectUrl') ?? ''
    )
    back.searchParams.set('loginToken', token)
    return route.fulfill({ status: 302, headers: { location: back.href } })
  }

test('Twake Space frames the chat of a space: messages, composer, info panel', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Embedded ${stamp}`
  const roomId = await createRoom(name, `framed ${stamp}`)
  await browser.route(`**${SPACE_PAGE}`, route =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: spacePage(roomId)
    })
  )
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await app.open(SPACE_PAGE)
  const chat = browser.frameLocator('iframe[title="Chat"]')
  await expect(chat.getByTestId('timeline')).toContainText(`framed ${stamp}`, {
    timeout: 30_000
  })
  await expect(chat.getByRole('banner')).toHaveCount(0)
  await expect(chat.getByTestId('room-list')).toHaveCount(0)
  await expect(
    chat.getByRole('navigation', { name: 'Conversations' })
  ).toHaveCount(0)
  await expect(chat.getByTestId('header-search')).toHaveCount(0)
  await expect(chat.getByTestId('info-toggle')).toBeVisible()
  const toggleBox = await chat.getByTestId('info-toggle').boundingBox()
  const timelineBox = await chat.getByTestId('timeline').boundingBox()
  expect(timelineBox?.y ?? Infinity).toBeLessThanOrEqual(toggleBox?.y ?? 0)
  await expect(chat.getByTestId('start-call')).toHaveCount(0)
  await expect(chat.getByTestId('header-favourite')).toHaveCount(0)
  expect(
    await browser.evaluate(() => {
      const frame = document.querySelector<HTMLIFrameElement>(
        'iframe[title="Chat"]'
      )
      const timeline = frame?.contentDocument?.querySelector(
        '[data-testid="timeline"]'
      )
      return timeline
        ? getComputedStyle(timeline).backgroundImage
        : 'no timeline'
    })
  ).toBe('none')
  const sheet = await browser.evaluate(() => {
    const doc = document.querySelector<HTMLIFrameElement>(
      'iframe[title="Chat"]'
    )?.contentDocument
    const conversation = doc?.querySelector('#conversation')
    const timeline = doc?.querySelector('[data-testid="timeline"]')
    if (!conversation?.parentElement || !timeline) return null
    return {
      paper: getComputedStyle(conversation).backgroundColor,
      around: getComputedStyle(conversation.parentElement).backgroundColor,
      timeline: getComputedStyle(timeline).backgroundColor,
      border: getComputedStyle(conversation).borderTopWidth,
      inset: getComputedStyle(timeline).marginRight
    }
  })
  expect(sheet).not.toBeNull()
  expect(sheet?.around).toBe(sheet?.paper)
  expect(sheet?.timeline).toBe(sheet?.paper)
  expect(sheet?.border).toBe('0px')
  expect(sheet?.inset).toBe('16px')
  await expect(chat.getByRole('heading', { level: 1, name })).toBeAttached()

  await chat.getByTestId('composer-input').fill(`from the space ${stamp}`)
  await chat.getByTestId('composer-send').click()
  await expect(chat.getByTestId('timeline')).toContainText(
    `from the space ${stamp}`
  )

  await chat.getByRole('button', { name: 'Show room info' }).click()
  await expect(chat.getByTestId('info-panel')).toContainText(name)
  await expect(chat.getByTestId('timeline')).toBeVisible()
  const side = await browser.evaluate(async () => {
    const doc = document.querySelector<HTMLIFrameElement>(
      'iframe[title="Chat"]'
    )?.contentDocument
    const pane = doc
      ?.querySelector('[data-testid="info-panel"]')
      ?.closest('[role="complementary"]')
    const hero = doc?.querySelector('[data-testid="detail-hero"]')
    const conversation = doc?.querySelector('#conversation')
    if (!pane || !hero || !conversation) return null
    await Promise.all(
      pane.getAnimations({ subtree: true }).map(animation => animation.finished)
    )
    return {
      paper: getComputedStyle(conversation).backgroundColor,
      pane: getComputedStyle(pane).backgroundColor,
      hero: getComputedStyle(hero).backgroundColor,
      across: pane.scrollWidth - pane.clientWidth,
      scrollers: (() => {
        let count = 0
        for (
          let element: Element | null = hero;
          element && element !== pane.parentElement;
          element = element.parentElement
        ) {
          if (/auto|scroll/.test(getComputedStyle(element).overflowY))
            count += 1
        }
        return count
      })()
    }
  })
  expect(side).not.toBeNull()
  expect(side?.pane).toBe(side?.paper)
  expect(side?.hero).toBe(side?.paper)
  expect(side?.across).toBe(0)
  expect(side?.scrollers).toBe(1)
  await expect(chat.getByTestId('info-message')).toHaveCount(0)
  await chat.getByTestId('info-close').click()
  await expect(chat.getByTestId('info-panel')).toHaveCount(0)
  expect(await browser.url()).toContain(SPACE_PAGE)
})

test('in Twake Space, no link takes the frame out of the room alone (D39)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Kept ${stamp}`, `kept ${stamp}`)
  await browser.route(`**${SPACE_PAGE}`, route =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: spacePage(roomId)
    })
  )
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await app.open(SPACE_PAGE)
  const chat = browser.frameLocator('iframe[title="Chat"]')
  await expect(chat.getByTestId('timeline')).toContainText(`kept ${stamp}`, {
    timeout: 30_000
  })
  const expectRoomAlone = async (): Promise<void> => {
    await expect(chat.getByTestId('composer-input')).toBeVisible({
      timeout: 30_000
    })
    await expect(chat.getByRole('banner')).toHaveCount(0)
    await expect(chat.getByTestId('room-list')).toHaveCount(0)
    await expect(
      chat.getByRole('navigation', { name: 'Conversations' })
    ).toHaveCount(0)
  }

  await browser.evaluate(() => {
    const frame = document.querySelector<HTMLIFrameElement>(
      'iframe[title="Chat"]'
    )
    const view = frame?.contentWindow
    if (view) {
      view.open = (url?: string | URL) => {
        document.body.dataset.opened = String(url)
        return null
      }
    }
  })
  await chat
    .getByRole('button', { name: 'View the profile of bob' })
    .first()
    .click()
  await chat.getByTestId('profile-panel').getByTestId('profile-message').click()
  await expect
    .poll(() => browser.evaluate(() => document.body.dataset.opened ?? ''), {
      timeout: 30_000
    })
    .toMatch(/^\/rooms\/!/)
  await expect(chat.getByTestId('timeline')).toContainText(`kept ${stamp}`)
  await expectRoomAlone()

  await browser.evaluate(() => {
    const frame = document.querySelector<HTMLIFrameElement>(
      'iframe[title="Chat"]'
    )
    const view = frame?.contentWindow
    view?.history.pushState(null, '', '/settings/profile')
    view?.dispatchEvent(new PopStateEvent('popstate'))
  })
  await expect(chat.getByTestId('app-version')).toHaveCount(0)
  await expectRoomAlone()
  expect(await browser.url()).toContain(SPACE_PAGE)
})

test('in Twake Space, a message offers no « Ask my assistant » (D164)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `No assistant ${stamp}`
  const roomId = await createRoom(name, `ask about ${stamp}`)
  await browser.route(`**${SPACE_PAGE}`, route =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: spacePage(roomId)
    })
  )
  await bobIsTheAssistant({ app, browser, screen })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const alone = screen.getByTestId('message').filter({ hasText: stamp })
  await alone.getByTestId('message-hover').hover({ timeout: 30_000 })
  await alone.getByTestId('message-more').click()
  await screen.getByTestId('message-ai').click()
  await expect(screen.getByTestId('message-ask-assistant')).toBeVisible({
    timeout: 30_000
  })
  await browser.keyboard.press('Escape')
  await browser.keyboard.press('Escape')

  await app.open(SPACE_PAGE)
  const chat = browser.frameLocator('iframe[title="Chat"]')
  const framed = chat.getByTestId('message').filter({ hasText: stamp })
  await expect(framed).toBeVisible({ timeout: 30_000 })
  expect(
    await browser.evaluate(() => {
      const bubble = document
        .querySelector<HTMLIFrameElement>('iframe[title="Chat"]')
        ?.contentDocument?.querySelector('[data-testid="message-bubble"]')
      return bubble ? getComputedStyle(bubble).outlineStyle : 'no bubble'
    })
  ).toBe('solid')
  await framed.getByTestId('message-hover').hover({ timeout: 30_000 })
  await framed.getByTestId('message-more').click()
  await expect(chat.getByTestId('message-copy-link')).toBeVisible()
  if ((await chat.getByTestId('message-ai').count()) > 0) {
    await chat.getByTestId('message-ai').click()
  }
  await expect(chat.getByTestId('message-ask-assistant')).toHaveCount(0)
})

test('the Chat tab of a space of Twake Space shows its General room (D132)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const generalId = await createRoom(
    `General ${stamp}`,
    `in general ${stamp}`,
    [],
    { alias: `twake-space-e2e${stamp}-general` }
  )
  const spaceId = await putInSpace(`Space ${stamp}`, generalId)
  await browser.route(`**${SPACE_PAGE}`, route =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: spacePage(spaceId)
    })
  )
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await app.open(SPACE_PAGE)
  const chat = browser.frameLocator('iframe[title="Chat"]')
  await expect(chat.getByTestId('timeline')).toContainText(
    `in general ${stamp}`,
    { timeout: 30_000 }
  )
  await expect(
    chat.getByRole('heading', { level: 1, name: `General ${stamp}` })
  ).toBeAttached()

  const framePath = (): Promise<string> =>
    browser.evaluate(
      () =>
        document.querySelector<HTMLIFrameElement>('iframe[title="Chat"]')
          ?.contentWindow?.location.pathname ?? ''
    )
  await browser.evaluate(general => {
    const view = document.querySelector<HTMLIFrameElement>(
      'iframe[title="Chat"]'
    )?.contentWindow
    view?.history.pushState(null, '', `/rooms/${encodeURIComponent(general)}`)
    view?.dispatchEvent(new PopStateEvent('popstate'))
  }, generalId)
  await expect
    .poll(framePath)
    .toBe(`/embed/rooms/${encodeURIComponent(spaceId)}`)
  await expect(chat.getByTestId('timeline')).toContainText(
    `in general ${stamp}`
  )
  await expect(chat.getByTestId('room-list')).toHaveCount(0)

  await browser.evaluate(
    ([space, general]) => {
      const view = document.querySelector<HTMLIFrameElement>(
        'iframe[title="Chat"]'
      )?.contentWindow
      if (!view) return
      view.open = (url?: string | URL) => {
        document.body.dataset.opened = String(url)
        return null
      }
      view.history.pushState(
        null,
        '',
        `/embed/rooms/${encodeURIComponent(space)}?user=%40bob%3Alocalhost`
      )
      view.dispatchEvent(new PopStateEvent('popstate'))
      setTimeout(() => {
        view.history.pushState(
          null,
          '',
          `/rooms/${encodeURIComponent(general)}`
        )
        view.dispatchEvent(new PopStateEvent('popstate'))
      }, 500)
    },
    [spaceId, generalId] as const
  )
  await expect
    .poll(framePath)
    .toBe(`/embed/rooms/${encodeURIComponent(spaceId)}`)
  await expect(chat.getByTestId('profile-panel')).toHaveCount(0)
  expect(await browser.evaluate(() => document.body.dataset.opened ?? '')).toBe(
    ''
  )
})

test('in Twake Space, a link to a room of Meet opens in its call window', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Meet link ${stamp}`, `meet link ${stamp}`)
  await browser.route(`**${SPACE_PAGE}`, route =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: spacePage(roomId)
    })
  )
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await app.open(SPACE_PAGE)
  const chat = browser.frameLocator('iframe[title="Chat"]')
  const room = `http://127.0.0.1:8071/meet-${stamp}`
  await chat.getByTestId('composer-input').fill(`join ${room}`)
  await chat.getByTestId('composer-send').click()
  await chat.getByTestId('timeline').getByRole('link', { name: room }).click()

  await expect
    .poll(() =>
      browser.evaluate(() => (window as unknown as { pips: string[] }).pips)
    )
    .toEqual([room])
  expect(await browser.url()).toContain(SPACE_PAGE)
})

test('in Twake Space, the dialogs and the image viewer cover its whole page', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Overlay ${stamp}`, `overlay ${stamp}`)
  await browser.route(`**${SPACE_PAGE}`, route =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: spacePage(roomId)
    })
  )
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await app.open(SPACE_PAGE)
  const chat = browser.frameLocator('iframe[title="Chat"]')
  const overlay = browser.frameLocator(`iframe[name="${OVERLAY}"]`)
  await expect(chat.getByTestId('timeline')).toContainText(`overlay ${stamp}`, {
    timeout: 30_000
  })

  for (const caption of ['First photo', 'Second photo']) {
    await chat
      .getByTestId('composer-file')
      .setInputFiles(new URL('../fixtures/photo.png', import.meta.url).pathname)
    await expect(chat.getByTestId('composer-attachment')).toBeVisible()
    await chat.getByTestId('composer-input').fill(caption)
    await chat.getByTestId('composer-send').click()
    await expect(
      chat.getByTestId('image-preview').getByRole('img', { name: caption })
    ).toBeVisible({ timeout: 30_000 })
  }

  await expect(
    chat.getByRole('article', { name: /Second photo.*Sent$/ })
  ).toHaveCount(1, { timeout: 30_000 })
  await chat.getByTestId('image-preview').last().click()
  const viewer = overlay.getByTestId('image-viewer')
  await expect(viewer.getByRole('img', { name: 'Second photo' })).toBeVisible()
  await expect(chat.getByTestId('image-viewer')).toHaveCount(0)
  await expect
    .poll(() =>
      browser.evaluate(() =>
        (window as unknown as { regions: unknown[] }).regions.at(-1)
      )
    )
    .toBe('full')
  expect(
    await browser.evaluate(() => {
      const frame = document.querySelector<HTMLIFrameElement>(
        'iframe[title="Chat overlay"]'
      )
      const backdrop =
        frame?.contentDocument?.querySelector('.MuiBackdrop-root')
      return backdrop
        ? backdrop.getBoundingClientRect().height === window.innerHeight
        : 'no backdrop'
    })
  ).toBe(true)
  await expect
    .poll(
      async () => {
        await browser.keyboard.press('ArrowLeft')
        return viewer.textContent()
      },
      { timeout: 15_000 }
    )
    .toContain('1 of 2')
  await viewer.getByLabel('Close').click()
  await expect(viewer).toBeHidden()

  await expect
    .poll(() =>
      browser.evaluate(() =>
        (window as unknown as { regions: unknown[] }).regions.at(-1)
      )
    )
    .toEqual([])
  await chat.getByTestId('composer-input').fill(`after the viewer ${stamp}`)
  await chat.getByTestId('composer-send').click()
  await expect(chat.getByTestId('timeline')).toContainText(
    `after the viewer ${stamp}`
  )
})

test('the frame reports its path and never adds a history entry', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Embedded path ${stamp}`, `path ${stamp}`)
  await browser.route(`**${SPACE_PAGE}`, route =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: spacePage(roomId)
    })
  )
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({
    timeout: 30_000
  })
  await app.open(SPACE_PAGE)
  const chat = browser.frameLocator(`iframe[name="${FRAME}"]`)
  await expect(chat.getByTestId('timeline')).toContainText(`path ${stamp}`, {
    timeout: 30_000
  })

  const reported = (): Promise<{ resourceId: string; path: string }[]> =>
    browser.evaluate(
      () =>
        (window as unknown as { paths: { resourceId: string; path: string }[] })
          .paths
    )
  await expect
    .poll(async () => (await reported()).at(0)?.resourceId)
    .toBe(roomId)
  const historyLength = await browser.evaluate(() => window.history.length)

  await browser.evaluate((id: string) => {
    const frame = document.querySelector('iframe')
    frame?.contentWindow?.postMessage(
      {
        type: 'twake-embed:navigate',
        resourceId: id,
        path: '?user=%40bob%3Alocalhost'
      },
      location.origin
    )
  }, roomId)
  await expect(chat.getByTestId('profile-panel')).toBeVisible({
    timeout: 30_000
  })
  await browser.evaluate(() => {
    document
      .querySelector('iframe')
      ?.contentWindow?.history.pushState(null, '', '?thread=%24none')
  })
  await expect
    .poll(async () => (await reported()).at(-1)?.path)
    .toBe('?thread=%24none')
  expect(await browser.evaluate(() => window.history.length)).toBe(
    historyLength
  )
})

test('without a session, the frame offers to sign in and stays on its page', async ({
  app,
  browser,
  screen
}) => {
  const roomId = await createRoom(
    `Embedded signed out ${String(Date.now())}`,
    'hello'
  )
  await app.open(`/embed/rooms/${encodeURIComponent(roomId)}`)
  await expect(screen.getByTestId('sign-in')).toBeVisible({ timeout: 30_000 })
  expect(await browser.url()).toContain('/embed/rooms/')
})

test('the frame signs in by itself, in a hidden frame, without leaving its page', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Embedded silent ${stamp}`, `silent ${stamp}`)
  const token = await aliceLoginToken({ browser, screen })
  await browser.route(`**${SPACE_PAGE}`, route =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: spacePage(roomId)
    })
  )
  await browser.route(SSO_REDIRECT, signedInAtSso(token))

  await app.open(SPACE_PAGE)
  const chat = browser.frameLocator('iframe[title="Chat"]')
  await expect(chat.getByTestId('timeline')).toContainText(`silent ${stamp}`, {
    timeout: 30_000
  })
  expect(await browser.url()).toContain(SPACE_PAGE)
})

test('when the silent sign-in gets no answer, the popup signs the frame in', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Embedded popup ${stamp}`, `popup ${stamp}`)
  const token = await aliceLoginToken({ browser, screen })
  await browser.route(`**${SPACE_PAGE}`, route =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: spacePage(roomId)
    })
  )
  let asked = 0
  await browser.route(SSO_REDIRECT, route => {
    asked += 1
    return asked === 1
      ? route.fulfill({
          status: 200,
          contentType: 'text/html',
          body: '<!doctype html><title>Portal</title>'
        })
      : signedInAtSso(token)(route)
  })

  await app.open(SPACE_PAGE)
  const chat = browser.frameLocator('iframe[title="Chat"]')
  await chat.getByTestId('sign-in').click({ timeout: 30_000 })
  await expect(chat.getByTestId('timeline')).toContainText(`popup ${stamp}`, {
    timeout: 30_000
  })
  expect(asked).toBe(2)
  expect(await browser.evaluate(() => window.loginRequired)).toBe(0)
})

test('the frame of Twake Space joins the client of an open tab of Chat', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Beside a tab ${stamp}`, `beside ${stamp}`)
  await browser.route(`**${SPACE_PAGE}`, route =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: spacePage(roomId)
    })
  )
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await browser.evaluate(() => {
    window.secondTab = window.open('/', '_blank')
  })
  await expect
    .poll(
      () =>
        browser.evaluate(
          () =>
            (window.secondTab?.document.querySelector(
              '[data-testid="room-list"]'
            ) ?? null) !== null
        ),
      { timeout: 30_000 }
    )
    .toBe(true)

  await app.open(SPACE_PAGE)
  const chat = browser.frameLocator(`iframe[name="${FRAME}"]`)
  await expect(chat.getByTestId('timeline')).toContainText(`beside ${stamp}`, {
    timeout: 30_000
  })
  await expect(chat.getByTestId('other-tab')).toHaveCount(0)
})

test('in Twake Space, a message elsewhere is notified by Space, which opens its space (D114)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const shownId = await createRoom(`Shown ${stamp}`, 'Shown in Space')
  const otherId = await createRoom(`Elsewhere ${stamp}`, 'Not shown')
  const otherSpaceId = await putInSpace(`Space of ${stamp}`, otherId)
  await browser.route('**/twake-space-e2e/notify', route =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: `<!doctype html><html lang="en"><title>Twake Space</title>
<script>
const hello = target => target.postMessage({ type: 'twake-embed:hello' }, location.origin)
addEventListener('message', event => {
  if (event.origin !== location.origin) return
  if (event.data?.type === 'twake-embed:ready' && event.source) hello(event.source)
  if (event.data?.type === 'twake-embed:notification') {
    // All of them: another test may write to this user at the same time
    document.body.dataset.notification = (document.body.dataset.notification ?? '') + event.data.title + ' - ' + event.data.body + ' | '
    document.body.dataset.resource = (document.body.dataset.resource ?? '') + (event.data.resourceId ?? '') + ' | '
  }
})
</script>
<body style="margin:0"><main><h1>Space</h1>
<iframe title="Chat" style="border:0;width:80vw;height:80vh"
  sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-downloads"
  onload="hello(this.contentWindow)"
  src="/embed/rooms/${encodeURIComponent(shownId)}"></iframe></main></body></html>`
    })
  )
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await app.open('/twake-space-e2e/notify')
  const chat = browser.frameLocator('iframe[title="Chat"]')
  await expect(chat.getByTestId('timeline')).toContainText('Shown in Space', {
    timeout: 30_000
  })
  await browser.locator('h1').click()
  await bobSays(otherId, `news ${stamp}`)

  await expect(browser.locator('body')).toHaveAttribute(
    'data-notification',
    new RegExp(`Elsewhere ${stamp} - news ${stamp}`),
    { timeout: 30_000 }
  )
  await expect(browser.locator('body')).toHaveAttribute(
    'data-resource',
    new RegExp(otherSpaceId.replace(/[.*+?^$\{}()|[\]\\]/g, '\\$&'))
  )
})

test('in Twake Space, an empty conversation shows the empty state of Space (D149)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const discussion = await bobRoomAliceJoined(`Embed empty ${stamp}`)
  const broadcastName = `Embed empty broadcast ${stamp}`
  const broadcast = await aliceBroadcastBobJoined(broadcastName)
  const alice = await login('alice')
  await putRoomState(alice, broadcast, 'm.room.history_visibility', '', {
    history_visibility: 'world_readable'
  })
  await putRoomState(alice, broadcast, 'app.twake.chat.public_page', '', {
    enabled: true
  })
  let framed = discussion
  await browser.route(`**${SPACE_PAGE}`, route =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: spacePage(framed)
    })
  )
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await app.open(SPACE_PAGE)
  const chat = browser.frameLocator('iframe[title="Chat"]')
  const empty = chat.getByTestId('empty-conversation')
  const illustration = chat.locator('[data-testid="empty-conversation"] img')
  await expect(empty).toContainText('There are no messages in this chat yet', {
    timeout: 30_000
  })
  await expect(illustration).toHaveCount(1)
  await expect(illustration).toHaveAttribute('src', '/images/empty-chat.svg')
  await expect(empty).not.toContainText('Send a message or tap the greeting')
  await chat.getByTestId('composer-input').click()
  await expectNoAxeViolations(browser)

  framed = broadcast
  await app.open(SPACE_PAGE)
  await expect(empty).toContainText(`Channel "${broadcastName}" is created`, {
    timeout: 30_000
  })
  await expect(illustration).toHaveCount(1)
  await expect(illustration).toHaveAttribute('src', '/images/empty-chat.svg')
  await expect(empty.getByTestId('invite-followers')).toBeVisible()
  await expect(empty.getByTestId('empty-public-link')).toBeVisible()
  await expect(empty).not.toContainText(/\d{2}\/\d{2}\/\d{2}/)
  await expect(empty).not.toContainText(
    'Only the owner and moderators post in it'
  )
})

test('the room route makes a conversation in the space with ?create= (#674)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const generalId = await createRoom(`General ${stamp}`, `general ${stamp}`)
  const spaceId = await putInSpace(`Create space ${stamp}`, generalId)
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await app.open(`/embed/rooms/${encodeURIComponent(spaceId)}?create=group`)
  await expect(screen.getByTestId('create-parent')).toHaveValue(spaceId, {
    timeout: 30_000
  })
  await screen.getByLabel('Group name').fill(`Made ${stamp}`)
  await screen.getByTestId('create-submit').click()
  await expect(browser).toHaveURL(
    new RegExp(`/embed/rooms/${encodeURIComponent(spaceId)}$`),
    { timeout: 30_000 }
  )
})

test('the frame reports the favourite spaces as metadata (#675)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const generalId = await createRoom(`General ${stamp}`, `fav ${stamp}`)
  const spaceId = await putInSpace(`Fav space ${stamp}`, generalId)
  await browser.route(`**${SPACE_PAGE}`, route =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: spacePage(spaceId)
    })
  )
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await app.open(SPACE_PAGE)

  const favourite = (): Promise<number | undefined> =>
    browser.evaluate((id: string) => {
      const sent = (
        window as unknown as {
          metadata: { resourceId: string; name: string; value: number }[][]
        }
      ).metadata
      return sent
        .at(-1)
        ?.find(entry => entry.resourceId === id && entry.name === 'favourite')
        ?.value
    }, spaceId)
  await expect.poll(favourite, { timeout: 30_000 }).toBe(0)
  await aliceTagsFavourite(spaceId, true)
  await expect.poll(favourite, { timeout: 30_000 }).toBe(1)
  await aliceTagsFavourite(spaceId, false)
  await expect.poll(favourite, { timeout: 30_000 }).toBe(0)
})

test('the frame tells Twake Space whether the conversation left its top (D900)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const short = await bobRoomAliceJoined(`Embed short ${stamp}`)
  await bobSays(short, `Hello ${stamp}`)
  const long = await bobRoomAliceJoined(`Embed long ${stamp}`)
  for (let line = 1; line <= 40; line += 1) {
    await bobSays(long, `Line ${String(line)} ${stamp}`)
  }
  await aliceReadsUpToLast(long)
  let framed = short
  await browser.route(`**${SPACE_PAGE}`, route =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: spacePage(framed)
    })
  )
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  const scrolls = (): Promise<boolean[]> =>
    browser.evaluate(
      () => (window as unknown as { scrolls: boolean[] }).scrolls
    )
  const chat = browser.frameLocator('iframe[title="Chat"]')

  await app.open(SPACE_PAGE)
  await expect(chat.getByText(`Hello ${stamp}`)).toBeVisible({
    timeout: 30_000
  })
  expect(await scrolls()).toEqual([])

  framed = long
  await app.open(SPACE_PAGE)
  await expect(chat.getByText(`Line 40 ${stamp}`)).toBeVisible({
    timeout: 30_000
  })
  await expect.poll(async () => (await scrolls()).at(-1)).toBe(true)
})

test('Reload of the new-version dialog leaves no dead dialog on the overlay of Twake Space', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Reload ${stamp}`, `after reload ${stamp}`)
  await browser.route(`**${SPACE_PAGE}`, route =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: spacePage(roomId)
    })
  )
  await browser.route('**/version.json', route =>
    route.fulfill({ status: 200, json: { build: 'other-build' } })
  )
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await app.open(SPACE_PAGE)
  const chat = browser.frameLocator('iframe[title="Chat"]')
  const overlay = browser.frameLocator(`iframe[name="${OVERLAY}"]`)
  await expect(chat.getByTestId('timeline')).toContainText(
    `after reload ${stamp}`,
    { timeout: 30_000 }
  )
  await browser.evaluate(() => {
    const frame = document.querySelector<HTMLIFrameElement>(
      'iframe[title="Chat"]'
    )
    frame?.contentWindow?.dispatchEvent(new Event('twake:check-version'))
  })
  await expect(overlay.getByTestId('new-version-dialog')).toBeVisible({
    timeout: 15_000
  })

  await browser.unroute('**/version.json')
  await overlay.getByTestId('new-version-reload').click()

  await expect(chat.getByTestId('timeline')).toContainText(
    `after reload ${stamp}`,
    { timeout: 30_000 }
  )
  await expect(overlay.getByTestId('new-version-dialog')).toHaveCount(0)
  await expect(overlay.locator('.MuiModal-root')).toHaveCount(0)
})

test('on a phone, the side panel of the frame covers the whole page of Twake Space', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Embedded phone ${stamp}`, `phone ${stamp}`)
  await browser.route(`**${SPACE_PAGE}`, route =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: spacePage(roomId)
    })
  )
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await browser.setViewport({ width: 390, height: 844 })
  await app.open(SPACE_PAGE)
  const chat = browser.frameLocator('iframe[title="Chat"]')
  const overlay = browser.frameLocator(`iframe[name="${OVERLAY}"]`)
  await expect(chat.getByTestId('timeline')).toContainText(`phone ${stamp}`, {
    timeout: 30_000
  })

  await chat.getByTestId('info-toggle').click()

  const panel = overlay.getByRole('dialog', { name: 'Details' })
  await expect(panel).toBeVisible({ timeout: 15_000 })
  await expect(chat.getByTestId('info-panel')).toHaveCount(0)
  const box = (await panel.boundingBox())!
  expect(box.x).toBeLessThanOrEqual(1)
  expect(box.y).toBeLessThanOrEqual(1)
  expect(box.width).toBeGreaterThanOrEqual(389)
  expect(box.height).toBeGreaterThanOrEqual(843)

  await browser.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  await expect(chat.getByTestId('timeline')).toBeVisible()

  await browser.setViewport({ width: 1280, height: 720 })
})

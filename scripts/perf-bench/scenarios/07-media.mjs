// Media: the images, videos and files of « Perf media » (read only: 40 photos
// in albums, 6 videos, 6 PDF files, 20 links), the viewer, the players. What
// is sent (an audio file, a code block) goes to « Perf write C » alone.
import { APP } from '../lib.mjs'
import { call, login, room, roomsByName } from '../matrix.mjs'

const GROUP = 'Media'
const MEDIA = 'Perf media'
const WRITE = 'Perf write C'
const TONE = new URL('../../../e2e/fixtures/tone.wav', import.meta.url).pathname
const PHOTOS = '[data-testid="timeline"] [data-testid="image-preview"] img'

/**
 * Times `act` until the first image of `css` is decoded, and until every one
 * of them on screen is (three frames in a row). Both from the click.
 */
async function measureImages(
  ctx,
  act,
  allName,
  css = PHOTOS,
  timeout = 20_000
) {
  await ctx.page.evaluate(
    ({ css, timeout }) => {
      let longTasksMs = 0
      const observer = new PerformanceObserver(list => {
        for (const entry of list.getEntries()) longTasksMs += entry.duration
      })
      observer.observe({ type: 'longtask' })
      window.__benchImages = new Promise(resolve => {
        const onEvent = event => {
          if (!event.isTrusted) return
          for (const type of ['pointerdown', 'keydown'])
            removeEventListener(type, onEvent, true)
          const startedAt = event.timeStamp
          const onScreen = img => {
            const box = img.getBoundingClientRect()
            return (
              box.width > 0 &&
              box.bottom > 0 &&
              box.top < innerHeight &&
              box.right > 0 &&
              box.left < innerWidth
            )
          }
          const decoded = img => img.complete && img.naturalWidth > 0
          let first = -1
          let steady = 0
          const tick = () => {
            const now = performance.now()
            const shown = [...document.querySelectorAll(css)].filter(onScreen)
            if (first < 0 && shown.some(decoded)) first = now - startedAt
            steady = shown.length > 0 && shown.every(decoded) ? steady + 1 : 0
            const isTimedOut = now - startedAt > timeout
            if (steady >= 3 || isTimedOut) {
              setTimeout(() => {
                observer.disconnect()
                resolve({
                  first,
                  all: isTimedOut ? -1 : now - startedAt,
                  longTasksMs,
                  count: shown.length
                })
              }, 300)
            } else requestAnimationFrame(tick)
          }
          requestAnimationFrame(tick)
        }
        for (const type of ['pointerdown', 'keydown'])
          addEventListener(type, onEvent, true)
      })
    },
    { css, timeout }
  )
  await act()
  const { first, all, longTasksMs } = await ctx.page.evaluate(
    () => window.__benchImages
  )
  return {
    ms: first,
    longTasksMs,
    timedOut: first < 0,
    also: [{ name: allName, ms: all }]
  }
}

let media
/** The ids of the room and of the first event whose body is `body` (read through the API once). */
async function eventOf(body) {
  if (!media) {
    const token = await login('perf')
    media = {
      token,
      roomId: (await roomsByName(token)).get(MEDIA),
      found: new Map()
    }
  }
  if (!media.found.has(body)) {
    let from = ''
    for (let i = 0; i < 20 && !media.found.has(body); i += 1) {
      const page = await call(
        'GET',
        `/_matrix/client/v3/rooms/${room(media.roomId)}/messages?dir=b&limit=100&from=${encodeURIComponent(from)}`,
        media.token
      )
      for (const event of page.chunk)
        if (event.content?.body)
          media.found.set(event.content.body, event.event_id)
      from = page.end
      if (!from) break
    }
  }
  return { roomId: media.roomId, eventId: media.found.get(body) }
}

/** « Perf media » opened on the message with `body` (far above the photos), unmeasured. */
async function jumpTo(ctx, body) {
  const { roomId, eventId } = await eventOf(body)
  await ctx.page.goto(
    `${APP}/rooms/${encodeURIComponent(roomId)}?event=${encodeURIComponent(eventId)}`
  )
  await ctx.page.getByTestId('timeline').waitFor({ timeout: 30_000 })
  await ctx.settle()
}

/** Times `act` (a key) until the picture of the viewer is another one, decoded. */
async function measureSwap(ctx, act, timeout = 15_000) {
  await ctx.page.evaluate(timeout => {
    const picture = () =>
      document.querySelector('[data-testid="image-viewer"] img')
    const before = picture()?.currentSrc
    window.__benchSwap = new Promise(resolve => {
      const onEvent = event => {
        if (!event.isTrusted) return
        removeEventListener('keydown', onEvent, true)
        const startedAt = event.timeStamp
        const tick = () => {
          const img = picture()
          if (
            img &&
            img.currentSrc !== before &&
            img.complete &&
            img.naturalWidth > 0
          )
            requestAnimationFrame(() =>
              resolve({ ms: performance.now() - startedAt })
            )
          else if (performance.now() - startedAt > timeout)
            resolve({ ms: performance.now() - startedAt, timedOut: true })
          else requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      }
      addEventListener('keydown', onEvent, true)
    })
  }, timeout)
  await act()
  return ctx.page.evaluate(() => window.__benchSwap)
}

const row = (ctx, name) => ctx.roomRow(name)
const viewer = ctx => ctx.page.getByTestId('image-viewer')

/** Opens the viewer on the newest photo, unmeasured. */
async function openViewer(ctx) {
  await ctx.openRoom(MEDIA)
  await ctx.page.getByTestId('image-preview').last().click()
  await viewer(ctx).waitFor()
  await ctx.page.waitForSelector('[data-testid="image-viewer"] img', {
    timeout: 15_000
  })
  await ctx.settle(300)
}

const closeViewer = async ctx => {
  await ctx.page.keyboard.press('Escape')
  await viewer(ctx).waitFor({ state: 'detached' })
}

/** A file of the room: the nth chip / video of the timeline, scrolled to. */
const pick = async (ctx, testId, name) => {
  const target = ctx.page.getByTestId(testId).filter({ hasText: name }).first()
  await target.scrollIntoViewIfNeeded()
  return target
}

export const scenarios = [
  {
    group: GROUP,
    name: 'Open « Perf media » (cold HTTP and service worker cache): first image decoded',
    runs: 5,
    async run(ctx) {
      await ctx.newPageLoad({ cold: true })
      return measureImages(
        ctx,
        async () => (await row(ctx, MEDIA)).click(),
        'Open « Perf media » (cold): every image on screen decoded'
      )
    }
  },
  {
    group: GROUP,
    name: 'Open « Perf media » (caches warm): first image decoded',
    async prepare(ctx) {
      await ctx.openRoom(MEDIA)
      await ctx.openRoom(WRITE)
    },
    run: async ctx => {
      return measureImages(
        ctx,
        async () => (await row(ctx, MEDIA)).click(),
        'Open « Perf media » (warm): every image on screen decoded'
      )
    },
    reset: ctx => ctx.openRoom(WRITE)
  },
  {
    group: GROUP,
    name: 'Open the image viewer (click on a photo → image decoded)',
    async prepare(ctx) {
      await ctx.openRoom(MEDIA)
      const photo = ctx.page.getByTestId('image-preview').last()
      await photo.click()
      await viewer(ctx).waitFor()
      await closeViewer(ctx)
    },
    run: ctx =>
      ctx.measure(() => ctx.page.getByTestId('image-preview').last().click(), {
        image: '[data-testid="image-viewer"] img'
      }),
    reset: closeViewer
  },
  {
    group: GROUP,
    name: 'Gallery: previous image (arrow left → image of the viewer changes)',
    async prepare(ctx) {
      await openViewer(ctx)
    },
    run: ctx => measureSwap(ctx, () => ctx.page.keyboard.press('ArrowLeft')),
    reset: ctx =>
      ctx.page.keyboard.press('ArrowRight').then(() => ctx.settle(300))
  },
  {
    group: GROUP,
    name: 'Gallery: next image (arrow right)',
    async prepare(ctx) {
      await openViewer(ctx)
      await ctx.page.keyboard.press('ArrowLeft')
      await ctx.settle(300)
    },
    run: ctx => measureSwap(ctx, () => ctx.page.keyboard.press('ArrowRight')),
    reset: ctx =>
      ctx.page.keyboard.press('ArrowLeft').then(() => ctx.settle(300))
  },
  {
    group: GROUP,
    name: 'Close the image viewer',
    async prepare(ctx) {
      await ctx.openRoom(MEDIA)
    },
    run: async ctx => {
      await ctx.page.getByTestId('image-preview').last().click()
      await viewer(ctx).waitFor()
      await ctx.page.waitForSelector('[data-testid="image-viewer"] img')
      await ctx.settle(300)
      return ctx.measure(
        () => ctx.page.getByTestId('image-viewer-close').click(),
        { gone: '[data-testid="image-viewer"]' }
      )
    }
  },

  // Videos
  {
    group: GROUP,
    name: 'Jump to the videos of the room (link to a message): video boxes shown',
    async prepare(ctx) {
      await ctx.openRoom(MEDIA)
    },
    // One evaluate: the route change and the clock are in the page
    run: async ctx => {
      const { roomId, eventId } = await eventOf('0-clip.mp4')
      const ms = await ctx.page.evaluate(
        ({ roomId, eventId }) =>
          new Promise(resolve => {
            const startedAt = performance.now()
            history.pushState(
              null,
              '',
              `/rooms/${encodeURIComponent(roomId)}?event=${encodeURIComponent(eventId)}`
            )
            dispatchEvent(new PopStateEvent('popstate'))
            const tick = () => {
              const box = document.querySelector(
                '[data-testid="video-preview"]'
              )
              if (box?.getClientRects().length)
                requestAnimationFrame(() =>
                  resolve(performance.now() - startedAt)
                )
              else if (performance.now() - startedAt > 15_000) resolve(-1)
              else requestAnimationFrame(tick)
            }
            tick()
          }),
        { roomId, eventId }
      )
      return { ms, timedOut: ms < 0 }
    },
    async reset(ctx) {
      await ctx.openRoom(WRITE)
      await ctx.openRoom(MEDIA)
    }
  },
  {
    group: GROUP,
    name: 'Play a video (click → viewer with the first frame)',
    async prepare(ctx) {
      await jumpTo(ctx, '0-clip.mp4')
      const play = await pick(ctx, 'video-play', '')
      await play.click()
      await viewer(ctx).waitFor()
      await closeViewer(ctx)
    },
    run: async ctx => {
      const play = await pick(ctx, 'video-play', '')
      return ctx.measure(() => play.click(), {
        image: '[data-testid="image-viewer"] video'
      })
    },
    reset: closeViewer
  },
  {
    group: GROUP,
    name: 'Video viewer: hand the video to the mini player',
    async prepare(ctx) {
      await jumpTo(ctx, '0-clip.mp4')
    },
    run: async ctx => {
      const play = await pick(ctx, 'video-play', '')
      await play.click()
      await ctx.page
        .getByTestId('video-viewer-compact')
        .waitFor({ timeout: 15_000 })
      await ctx.settle(300)
      return ctx.measure(
        () => ctx.page.getByTestId('video-viewer-compact').click(),
        { appear: '[data-testid="video-mini"]' }
      )
    },
    async reset(ctx) {
      await ctx.page.getByTestId('video-mini-close').click()
      await ctx.page.waitForSelector('[data-testid="video-mini"]', {
        state: 'detached'
      })
    }
  },

  // Files
  {
    group: GROUP,
    name: 'Open a PDF in the PDF viewer (click on the file → page frame shown)',
    async prepare(ctx) {
      await jumpTo(ctx, '0-report.pdf')
      await ctx.page.evaluate(() =>
        Object.defineProperty(navigator, 'pdfViewerEnabled', {
          get: () => true
        })
      )
    },
    run: async ctx => {
      const chip = await pick(ctx, 'file-chip', '.pdf')
      return ctx.measure(() => chip.click(), {
        appear: '[data-testid="pdf-viewer-frame"]'
      })
    },
    reset: closeViewer
  },
  {
    group: GROUP,
    name: 'Download a file (click → download started)',
    skip: 'a download does not show in the page: no measure that is not the driver round trip'
  },

  // Audio, code block (sent in « Perf write C »)
  {
    group: GROUP,
    name: 'Audio file: play (click → playing)',
    async prepare(ctx) {
      await ctx.openRoom(WRITE)
      await ctx.page.getByTestId('composer-file').setInputFiles(TONE)
      await ctx.page.getByTestId('composer-send').click()
      await ctx.page.waitForSelector('[data-testid="audio-player"]', {
        timeout: 30_000
      })
      await ctx.settle()
    },
    run: ctx =>
      ctx.measure(() => ctx.page.getByTestId('audio-play').last().click(), {
        more: '[data-testid="audio-play"][aria-label="Pause"]'
      }),
    async reset(ctx) {
      await ctx.page.getByTestId('audio-play').last().click()
      await ctx.page.waitForSelector(
        '[data-testid="audio-play"][aria-label="Pause"]',
        { state: 'detached' }
      )
    }
  },
  {
    group: GROUP,
    name: 'Link preview card shown',
    skip: 'Synapse of the stack has URL previews off (e2e routes preview_url)'
  },
  {
    group: GROUP,
    name: 'Code block: expand to the window',
    async prepare(ctx) {
      const { page } = ctx
      await ctx.openRoom(WRITE)
      await page.getByTestId('composer-input').click()
      await page.getByTestId('composer-formatting-toggle').click()
      await page.getByTestId('format-code_block').click()
      const code = page.getByTestId('composer-code')
      await code.pressSequentially('def f():')
      await code.press('Enter')
      await code.pressSequentially('    return 1')
      await page.getByTestId('composer-send').click()
      await page
        .locator('[data-testid="message"]:has-text("def f():") pre')
        .last()
        .waitFor({ timeout: 30_000 })
      await ctx.settle()
    },
    run: async ctx => {
      await ctx.page
        .locator('[data-testid="message"]:has-text("def f():") pre')
        .last()
        .hover()
      return ctx.measure(() => ctx.page.getByTestId('code-expand').click(), {
        appear: '[data-testid="code-expand-dialog"]'
      })
    },
    async reset(ctx) {
      await ctx.page.keyboard.press('Escape')
      await ctx.page.waitForSelector('[data-testid="code-expand-dialog"]', {
        state: 'detached'
      })
    }
  }
]

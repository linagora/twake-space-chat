import { type Browser } from '@e2e-dev/web'
import { expect } from 'e2e'

/**
 * The rules of RGAA 4.1 that axe can check: WCAG 2.1 and 2.2, levels A and
 * AA, then its best practices (landmarks, headings, one main...). The
 * contrast of colours is left out: the app takes the brand colours of
 * twake-mui as they are (DECISION.md D245, reverses D23).
 */
const WCAG_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

/**
 * Runs axe-core (loaded in every page by e2e.config.ts) on what is on
 * screen and fails with each violation and where it is.
 */
export async function expectNoAxeViolations(browser: Browser): Promise<void> {
  const violations = await browser.evaluate(async (tags: string[]) => {
    // A dialog that fades in is measured once shown, not halfway (a spinner
    // turns for ever: only the animations that end), in the page and in
    // the frames of the same origin (Chat inside Twake Space, D39)
    await Promise.all(
      [
        document,
        ...Array.from(
          document.querySelectorAll('iframe'),
          frame => frame.contentDocument
        )
      ]
        .flatMap(doc => doc?.getAnimations() ?? [])
        .filter(
          animation =>
            animation.effect?.getComputedTiming().endTime !== Infinity
        )
        .map(animation => animation.finished.catch(() => undefined))
    )
    const axe = (
      window as unknown as {
        axe?: {
          run: (
            context: object,
            options: object
          ) => Promise<{
            violations: {
              id: string
              help: string
              nodes: {
                html: string
                failureSummary?: string
              }[]
            }[]
          }>
        }
      }
    ).axe
    if (!axe) return ['axe-core is not loaded in the page']
    const result = await axe.run(document, {
      runOnly: { type: 'tag', values: tags },
      rules: { 'color-contrast': { enabled: false } }
    })
    // The best practices, but on the page: a tooltip, a menu or a list of
    // choices floats outside the landmarks by nature (a portal at the end
    // of the body); the WCAG rules above still check them. The bar of the
    // platform (@linagora/twake-bar 1.0.1) wraps each of its menus in an
    // unnamed <nav>: its own to fix, not Chat's
    // ponytail: drop the exclusion once twake-bar names its menus
    const practices = await axe.run(
      {
        include: [document],
        exclude: [
          ['[role="tooltip"]'],
          ['.MuiPopover-root'],
          ['.MuiPopper-root'],
          ['[data-testid="twake-bar"]']
        ]
      },
      { runOnly: { type: 'tag', values: ['best-practice'] } }
    )
    return [...result.violations, ...practices.violations].map(
      violation =>
        `${violation.id}: ${violation.nodes
          .slice(0, 4)
          .map(
            node =>
              `${node.html.slice(0, 140)} → ${(node.failureSummary ?? '')
                .replace(/\s+/g, ' ')
                .slice(0, 160)}`
          )
          .join(' || ')}`
    )
  }, WCAG_AA)
  expect(violations).toEqual([])
  // And no Content-Security-Policy violation (tests/csp-watch.js): against
  // the production image, a blocked request is a bug of the image
  const blocked = await browser.evaluate(
    () =>
      (window as unknown as { __cspViolations?: string[] }).__cspViolations ??
      []
  )
  expect(blocked).toEqual([])
}

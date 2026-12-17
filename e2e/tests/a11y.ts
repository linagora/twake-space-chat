import { type Browser } from '@e2e-dev/web'
import { expect } from 'e2e'

const WCAG_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

export async function expectNoAxeViolations(browser: Browser): Promise<void> {
  const violations = await browser.evaluate(async (tags: string[]) => {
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
  const blocked = await browser.evaluate(
    () =>
      (window as unknown as { __cspViolations?: string[] }).__cspViolations ??
      []
  )
  expect(blocked).toEqual([])
}

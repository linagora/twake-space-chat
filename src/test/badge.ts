// What an unread badge draws, read as jsdom gives it: the colours of the
// theme as its CSS variables.

export const BLUE = 'var(--twake-palette-primary-main)'
export const ON_BLUE = 'var(--twake-palette-primary-contrastText)'
export const RED = 'var(--twake-palette-error-main)'
export const ON_RED = 'var(--twake-palette-error-contrastText)'
export const GREY = 'var(--twake-palette-action-disabledBackground)'
const PAGE = 'var(--twake-palette-background-paper)'

/** Each pill the badge draws: its text, its background and its text colour. */
export const drawnPills = (
  badge: HTMLElement
): { text: string; background: string; color: string }[] =>
  [badge, ...badge.querySelectorAll('*')]
    .filter(pill => pill.textContent && pill.children.length === 0)
    .map(pill => {
      const style = getComputedStyle(pill)
      return {
        text: pill.textContent,
        background: style.backgroundColor,
        color: style.color
      }
    })

/**
 * A 2 px ring of the page colour around the badge: drawn by the badge, one of
 * its pills or the box that places it, as a shadow, an outline or a border.
 */
export const hasPageRing = (badge: HTMLElement): boolean =>
  [badge.parentElement, badge, ...badge.querySelectorAll('*')]
    .filter((part): part is Element => part !== null)
    .some(part => {
      const style = getComputedStyle(part)
      const drawn = `${style.boxShadow} ${style.outline} ${style.border}`
      return /(^|\s)2px(\s|$)/.test(drawn) && drawn.includes(PAGE)
    })

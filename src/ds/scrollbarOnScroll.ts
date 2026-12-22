const GREY = 'rgba(128, 128, 128, 0.45)'

const SHOWN_MS = 1500

const SCROLLING = 'data-scrolling'

export const barShownOnScroll = {
  scrollbarWidth: 'thin',
  scrollbarGutter: 'stable',
  scrollbarColor: 'transparent transparent',
  '&::-webkit-scrollbar-thumb': { backgroundColor: 'transparent' },
  [`&[${SCROLLING}]`]: { scrollbarColor: `${GREY} transparent` },
  [`&[${SCROLLING}]::-webkit-scrollbar-thumb`]: { backgroundColor: GREY }
} as const

export function showBarOnScroll(element: HTMLElement): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  const hide = (): void => {
    element.removeAttribute(SCROLLING)
  }
  const show = (): void => {
    if (!element.hasAttribute(SCROLLING)) element.setAttribute(SCROLLING, '')
    clearTimeout(timer)
    timer = setTimeout(hide, SHOWN_MS)
  }
  element.addEventListener('scroll', show, { passive: true })
  return () => {
    element.removeEventListener('scroll', show)
    clearTimeout(timer)
    hide()
  }
}

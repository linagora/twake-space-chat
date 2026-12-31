import { rem } from './rem'

export const tabularNums = { fontVariantNumeric: 'tabular-nums' } as const

export const messageText = {
  fontSize: rem(15),
  lineHeight: rem(20),
  '& h1, & h2, & h3, & h4, & h5, & h6': { fontSize: '1em', m: 0 },
  '& p': { m: 0 },
  '& ul, & ol': { my: 0.5, pl: 3 },
  '& ul': { listStyleType: 'disc' },
  '& ol': { listStyleType: 'decimal' },
  '& :is(ul, ol) ul': { listStyleType: 'circle' },
  '& :is(ul, ol) :is(ul, ol) ul': { listStyleType: 'square' }
} as const

export const oneLine = {
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap'
} as const

export const clampLines = (lines: number) =>
  ({
    display: '-webkit-box',
    WebkitLineClamp: lines,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
    overflowWrap: 'anywhere'
  }) as const

const countFormats = new Map<string, Intl.NumberFormat>()

export function formatCount(
  count: number,
  locale: string = document.documentElement.lang || 'en'
): string {
  let format = countFormats.get(locale)
  if (!format) {
    format = new Intl.NumberFormat(locale)
    countFormats.set(locale, format)
  }
  return format.format(count)
}

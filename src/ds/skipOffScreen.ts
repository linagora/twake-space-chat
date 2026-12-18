const OLD_WEBKIT =
  '@supports (font: -apple-system-body) and (content-visibility: auto) and (not (anchor-name: --a))'

const NO_CLIP_MARGIN =
  '@supports (content-visibility: auto) and (not (overflow-clip-margin: 1px))'

export const skipOffScreen = (
  estimate: number,
  clipMargin?: string
): Record<string, string | Record<string, string>> => ({
  contentVisibility: 'auto',
  containIntrinsicSize: `auto ${String(estimate)}px`,
  ...(clipMargin === undefined
    ? {
        [OLD_WEBKIT]: {
          contentVisibility: 'visible',
          contain: 'layout style paint'
        }
      }
    : {
        overflowClipMargin: clipMargin,
        [NO_CLIP_MARGIN]: {
          contentVisibility: 'visible',
          contain: 'layout style'
        }
      })
})

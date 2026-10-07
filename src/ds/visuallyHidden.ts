/**
 * Read by screen readers, never shown: the usual clip of a status or a
 * label the eye gets from elsewhere. Sizes in px: in `sx`, 1 means 100 %.
 */
export const visuallyHidden = {
  position: 'absolute',
  width: '1px',
  height: '1px',
  padding: 0,
  margin: '-1px',
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
  border: 0
} as const

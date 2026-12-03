// Local design system: the tables of a formatted message.
import { CAN_HOVER, CANNOT_HOVER } from '@/ds/hover'

/**
 * The rules of the tables of a message, for the root of its text: a grid in
 * the colours of the theme, the header cells tinted and bold. A table wider
 * than the text scrolls sideways in the box `sanitizeMessageHtml` puts around
 * it (`data-table-scroll`); the page never does. The expand button
 * (`data-table-slot`, filled by TableExpand) is fixed at the top right of the
 * frame (`data-table-wrap`), not of the box, so it stays in view while the
 * box scrolls. It shows on hover and when the focus is in the frame, and
 * always without hover, where it sits in a row of its own above the table
 * rather than over the text of the header.
 *
 * The box scrolls, not the table: a table with `display: block` loses its
 * role for screen readers in Safari before 17.
 *
 * Used by: RichText, formatted.
 */
export const tableStyles = {
  '& [data-table-wrap]': {
    position: 'relative',
    my: 0.5,
    [CANNOT_HOVER]: { pt: 4.5 }
  },
  '& [data-table-slot]': {
    position: 'absolute',
    top: 4,
    right: 4,
    zIndex: 1,
    opacity: 0,
    pointerEvents: 'none',
    '&:empty': { display: 'none' },
    [CANNOT_HOVER]: { opacity: 1, pointerEvents: 'auto', top: 0 }
  },
  '& [data-table-wrap]:focus-within [data-table-slot]': {
    opacity: 1,
    pointerEvents: 'auto'
  },
  [CAN_HOVER]: {
    '& [data-table-wrap]:hover [data-table-slot]': {
      opacity: 1,
      pointerEvents: 'auto'
    }
  },
  '& [data-table-scroll]': {
    maxWidth: '100%',
    overflowX: 'auto',
    // The bubble breaks words anywhere: a narrow column would then be one
    // letter wide
    overflowWrap: 'normal'
  },
  '& table': { borderCollapse: 'collapse' },
  '& caption': { textAlign: 'start', color: 'text.secondary' },
  '& th, & td': {
    px: 1,
    py: 0.5,
    border: 1,
    borderColor: 'divider',
    textAlign: 'start',
    verticalAlign: 'top'
  },
  '& th': { fontWeight: 700, backgroundColor: 'action.hover' }
} as const

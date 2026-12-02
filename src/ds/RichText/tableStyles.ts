// Local design system: the tables of a formatted message.

/**
 * The rules of the tables of a message, for the root of its text: a grid in
 * the colours of the theme, the header cells tinted and bold. A table wider
 * than the text scrolls sideways in the box `sanitizeMessageHtml` puts around
 * it (`data-table-scroll`); the page never does.
 *
 * The box scrolls, not the table: a table with `display: block` loses its
 * role for screen readers in Safari before 17.
 *
 * Used by: RichText, formatted.
 */
export const tableStyles = {
  '& [data-table-scroll]': {
    my: 0.5,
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

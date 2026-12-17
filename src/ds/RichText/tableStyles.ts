import { CAN_HOVER, CANNOT_HOVER } from '@/ds/hover'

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

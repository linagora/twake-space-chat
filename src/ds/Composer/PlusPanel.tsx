// The panel and the search of the « + » menu (designers' prototype, 2026-12-16):
// the rows float over the composer; the search takes the place of the text.
import { useEffect, useRef, type KeyboardEvent, type ReactElement } from 'react'

import { Icon } from '@linagora/twake-icons'
import { Box, Paper, Popper } from '@linagora/twake-mui'

import { Highlight } from '@/ds/Highlight/Highlight'
import { CAN_HOVER } from '@/ds/hover'

import { type PlusRow } from './plusRows'
import { type PlusMenu } from './usePlusMenu'

/** The words of the menu, from the app's translations. */
export interface PlusMenuLabels {
  closeLabel: string
  searchPlaceholder: string
  noResultsLabel: (query: string) => string
}

// 8 px between the composer and the panel, and from the edges of the window
const modifiers = [
  { name: 'offset', options: { offset: [0, 8] } },
  { name: 'preventOverflow', options: { padding: 8 } }
]

/** 30 px: the icon of an app as it is, the others on a tint of the theme. */
function RowIcon({ row }: { row: PlusRow }): ReactElement {
  if (row.isApp) return <Icon icon={row.icon} size={30} />
  return (
    <Box
      sx={theme => ({
        width: 30,
        height: 30,
        borderRadius: 1.5,
        display: 'grid',
        placeItems: 'center',
        color: theme.vars.palette.primary.main,
        backgroundColor: theme.alpha(theme.vars.palette.primary.main, 0.12)
      })}
    >
      <Icon icon={row.icon} size={18} />
    </Box>
  )
}

/** One line of a row: the match in bold, in the accent colour. */
function Line({ text, query }: { text: string; query: string }): ReactElement {
  return <Highlight text={text} query={query} isAccent isFirstOnly />
}

function Row({
  row,
  id,
  isActive,
  query,
  onRun
}: {
  row: PlusRow
  id: string
  isActive: boolean
  query: string
  onRun: () => void
}): ReactElement {
  return (
    <Box
      id={id}
      role="option"
      aria-selected={isActive}
      data-testid={row.id}
      // Keeps the focus in the search while clicking
      onMouseDown={event => {
        event.preventDefault()
      }}
      onClick={onRun}
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        px: 2,
        minHeight: 50,
        cursor: 'pointer',
        backgroundColor: isActive ? 'action.hover' : undefined,
        [CAN_HOVER]: { '&:hover': { backgroundColor: 'action.hover' } }
      }}
    >
      <RowIcon row={row} />
      <Box sx={{ minWidth: 0 }}>
        <Box
          sx={{
            typography: 'body2',
            fontWeight: 600,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap'
          }}
        >
          <Line text={row.title} query={query} />
        </Box>
        <Box
          sx={{
            typography: 'caption',
            color: 'text.secondary',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap'
          }}
        >
          <Line text={row.description} query={query} />
        </Box>
      </Box>
    </Box>
  )
}

/**
 * The actions over the composer, filtered by the search.
 *
 * How it works: a Popper (a layer of its own, portalled, as the list of
 * suggestions) left-aligned with `anchor`, about 500 px wide and never wider
 * than it, scrolling after about six rows. Without a match it says so in a
 * status instead of an empty list.
 *
 * Used by: Composer.
 */
export function PlusPanel({
  menu,
  labels,
  anchor
}: {
  menu: PlusMenu
  labels: PlusMenuLabels
  anchor: HTMLElement | null
}): ReactElement | null {
  if (!menu.isOpen || !anchor) return null
  return (
    <Popper
      open
      anchorEl={anchor}
      placement="top-start"
      modifiers={modifiers}
      sx={theme => ({ zIndex: theme.zIndex.modal + 1 })}
    >
      <Paper
        data-plus-panel=""
        elevation={8}
        sx={{
          width: 500,
          maxWidth: anchor.offsetWidth || '100vw',
          borderRadius: '20px',
          py: 1,
          maxHeight: 'min(318px, 50dvh)',
          overflowY: 'auto'
        }}
      >
        {menu.rows.length > 0 ? (
          <Box
            id={menu.id}
            role="listbox"
            aria-label={labels.searchPlaceholder}
          >
            {menu.rows.map(row => (
              <Row
                key={row.id}
                row={row}
                id={menu.rowId(row)}
                isActive={row === menu.activeRow}
                query={menu.query}
                onRun={() => {
                  menu.run(row, 'pointer')
                }}
              />
            ))}
          </Box>
        ) : (
          <Box
            role="status"
            sx={{
              typography: 'body2',
              color: 'text.secondary',
              px: 2,
              py: 1.5
            }}
          >
            {labels.noResultsLabel(menu.query)}
          </Box>
        )}
      </Paper>
    </Popper>
  )
}

/** Escape closes, the arrows move, Enter runs: the keys never reach the draft. */
function onSearchKey(
  event: KeyboardEvent<HTMLInputElement>,
  menu: PlusMenu
): void {
  if (event.nativeEvent.isComposing) return
  const { key } = event
  if (key === 'Escape') {
    event.stopPropagation()
    menu.close(true)
  } else if (key === 'ArrowDown') menu.move(1)
  else if (key === 'ArrowUp') menu.move(-1)
  else if (key === 'Enter' && menu.activeRow)
    menu.run(menu.activeRow, 'keyboard')
  // Enter with nothing found does nothing, and sends nothing
  else if (key !== 'Enter') return
  event.preventDefault()
}

/**
 * The search in the field, in place of the text: a fixed « / », then the
 * input. It is a combobox that controls the listbox of the panel; the arrows
 * move the active row, Enter runs it, Escape closes and gives the focus back
 * to the draft. Never part of the draft.
 *
 * How it works: an Effect focuses the input when it appears (the focus is
 * outside React; `autoFocus` is banned by lint).
 *
 * Used by: Composer.
 */
export function PlusSearch({
  menu,
  labels
}: {
  menu: PlusMenu
  labels: PlusMenuLabels
}): ReactElement {
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    input.current?.focus()
  }, [])
  const hasRows = menu.rows.length > 0
  return (
    <Box
      sx={{
        flex: 1,
        minWidth: 0,
        display: 'flex',
        alignItems: 'center',
        gap: 0.5,
        py: 1
      }}
    >
      <Box component="span" aria-hidden sx={{ color: 'text.secondary' }}>
        /
      </Box>
      <Box
        component="input"
        ref={input}
        type="text"
        role="combobox"
        aria-label={labels.searchPlaceholder}
        data-testid="composer-plus-search"
        aria-expanded={hasRows}
        aria-autocomplete="list"
        aria-controls={hasRows ? menu.id : undefined}
        aria-activedescendant={
          menu.activeRow ? menu.rowId(menu.activeRow) : undefined
        }
        placeholder={labels.searchPlaceholder}
        value={menu.query}
        onChange={event => {
          menu.search(event.target.value)
        }}
        onKeyDown={event => {
          onSearchKey(event, menu)
        }}
        sx={{
          flex: 1,
          minWidth: 0,
          font: 'inherit',
          color: 'text.primary',
          background: 'none',
          border: 0,
          outline: 0,
          p: 0,
          '&::placeholder': { color: 'text.secondary', opacity: 1 }
        }}
      />
    </Box>
  )
}

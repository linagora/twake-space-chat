// Local design system: the tables of a message opened in a window that fills
// the screen but stays a window, from a button that sits after each table
// (shown on hover, on focus, and always on a touch screen). Candidate for
// twake-ui.
import { useEffect, useState, type MouseEvent, type ReactElement } from 'react'
import { createPortal } from 'react-dom'

import { Icon } from '@linagora/twake-icons'
import { Box } from '@linagora/twake-mui'

import { ExpandWindow } from './ExpandWindow'
import { formattedStyles } from './formattedStyles'
import { IconAction } from '../IconAction/IconAction'
import { OpenInFull } from '../icons'
import { messageText } from '../text'

export interface TableExpandLabels {
  /** The name of the button. */
  buttonLabel: string
  /** The title of the window it opens. */
  title: string
  closeLabel: string
}

/**
 * The empty slots `sanitizeMessageHtml` leaves after each table box, found
 * again once the HTML is in the page. Looked up in an Effect because the
 * HTML is a string React puts in the page without knowing its nodes; a new
 * `html` replaces them.
 */
function useTableSlots(root: HTMLElement | null, html: string): HTMLElement[] {
  const [slots, setSlots] = useState<HTMLElement[]>([])
  useEffect(() => {
    setSlots(
      root ? [...root.querySelectorAll<HTMLElement>('[data-table-slot]')] : []
    )
  }, [root, html])
  return slots
}

/**
 * The markup of the table box before `slot`, read from a clone whose slots
 * are emptied: a table nested in a cell has its own slot, filled by a
 * portaled button that must not travel into the window as dead markup.
 */
function boxMarkup(slot: HTMLElement): string | null {
  const box = slot.previousElementSibling?.cloneNode(true)
  if (!(box instanceof HTMLElement)) return null
  for (const inner of box.querySelectorAll('[data-table-slot]'))
    inner.replaceChildren()
  return box.innerHTML
}

/**
 * One expand button in each table slot of `root` (a portal: the slot is
 * inside the sanitised HTML, the button is React's own, so a sender cannot
 * forge one), and the window of the table that was opened. The window gets
 * the table as the sanitised HTML the page holds, and the click handlers of
 * the message, so that its links, pills and spoilers work as in the message.
 *
 * Used by: RichText.
 */
export function TableExpand({
  root,
  html,
  labels,
  onClick,
  onContextMenu
}: {
  root: HTMLElement | null
  /** The HTML shown in `root`, to look for the slots again when it changes. */
  html: string
  labels: TableExpandLabels
  onClick: (event: MouseEvent) => void
  onContextMenu: (event: MouseEvent) => void
}): ReactElement {
  const slots = useTableSlots(root, html)
  const [table, setTable] = useState<string | null>(null)
  return (
    <>
      {slots.map((slot, index) =>
        createPortal(
          <IconAction
            size="small"
            label={labels.buttonLabel}
            data-testid="table-expand"
            onClick={() => {
              setTable(boxMarkup(slot))
            }}
            sx={theme => ({
              border: 1,
              borderColor: 'divider',
              backgroundColor: theme.vars.palette.background.paper
            })}
          >
            <Icon icon={OpenInFull} size={16} />
          </IconAction>,
          slot,
          index
        )
      )}
      {table !== null ? (
        <ExpandWindow
          title={labels.title}
          closeLabel={labels.closeLabel}
          testIdPrefix="table-expand"
          onClose={() => {
            setTable(null)
          }}
        >
          <Box
            tabIndex={0}
            onClick={onClick}
            onContextMenu={onContextMenu}
            dangerouslySetInnerHTML={{ __html: table }}
            // An array, not a spread: a rule of the window with the key of a
            // shared one would replace it; here both are emitted and the
            // window's only adds. The text size is the message's
            sx={[
              theme => formattedStyles(theme),
              messageText,
              theme => ({
                flex: 1,
                p: 2,
                overflowX: 'auto',
                overflowY: 'auto',
                // The table keeps its natural width: the area scrolls, the
                // cells do not squeeze. Separate borders, each drawn once (top
                // and left on the table, right and bottom on the cells), look
                // as the collapsed grid of the message, and stay with a sticky
                // header, which a collapsed table does not paint
                '& table': {
                  borderCollapse: 'separate',
                  borderSpacing: 0,
                  width: 'max-content',
                  borderTop: '1px solid',
                  borderLeft: '1px solid',
                  borderColor: 'divider'
                },
                '& th, & td': {
                  border: 0,
                  borderRight: '1px solid',
                  borderBottom: '1px solid',
                  borderColor: 'divider'
                },
                // The header row stays in view; opaque, or the rows would show
                // through (the tint of a header is translucent)
                '& thead th': {
                  position: 'sticky',
                  // Sticky counts from the padding edge of the area: the margin
                  // of the area (`p: 2`) is taken back so that the header
                  // stops at the very top
                  top: theme.spacing(-2),
                  zIndex: 1,
                  backgroundColor: theme.vars.palette.background.paper,
                  backgroundImage: `linear-gradient(${theme.vars.palette.action.hover}, ${theme.vars.palette.action.hover})`
                }
              })
            ]}
          />
        </ExpandWindow>
      ) : null}
    </>
  )
}

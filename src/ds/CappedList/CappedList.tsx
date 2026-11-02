// Local design system: a list that shows its first rows, with a button that
// shows more (the categories of the room list). Candidate for twake-ui.
import { useState, type ReactElement, type ReactNode } from 'react'

import { Button, List } from '@linagora/twake-mui'

const FIRST_ROWS = 5
const MORE_ROWS = 10

export interface CappedListProps {
  rows: readonly ReactNode[]
  /** How many rows stay shown at least: up to the room that is open. */
  keepRows?: number
  /** « Show more », then « Show less » once all are shown. */
  labels: { more: string; less: string }
}

export function CappedList({
  rows,
  keepRows = 0,
  labels
}: CappedListProps): ReactElement {
  const least = Math.max(FIRST_ROWS, keepRows)
  const [shown, setShown] = useState(least)
  // Grows with the open room, and stays: opening another one moves no row
  if (shown < keepRows) setShown(keepRows)
  const isAllShown = shown >= rows.length
  return (
    <>
      <List dense>{rows.slice(0, shown)}</List>
      {!isAllShown || least < rows.length ? (
        <Button
          size="small"
          aria-expanded={isAllShown}
          data-testid="capped-list-toggle"
          onClick={() => {
            setShown(isAllShown ? least : shown + MORE_ROWS)
          }}
          sx={{ mx: 1 }}
        >
          {isAllShown ? labels.less : labels.more}
        </Button>
      ) : null}
    </>
  )
}

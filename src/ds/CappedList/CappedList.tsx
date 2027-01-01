import { useState, type ReactElement, type ReactNode } from 'react'

import { Button, List } from '@linagora/twake-mui'

export const CAPPED_ROWS = 5
const MORE_ROWS = 10

export interface CappedListProps {
  rows: readonly ReactNode[]
  keepRows?: number
  labels: { more: string; less: string }
}

export function CappedList({
  rows,
  keepRows = 0,
  labels
}: CappedListProps): ReactElement {
  const least = Math.max(CAPPED_ROWS, keepRows)
  const [shown, setShown] = useState(least)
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

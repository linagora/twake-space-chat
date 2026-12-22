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
  buttonLabel: string
  title: string
  closeLabel: string
}

function useTableSlots(root: HTMLElement | null, html: string): HTMLElement[] {
  const [slots, setSlots] = useState<HTMLElement[]>([])
  useEffect(() => {
    setSlots(
      root ? [...root.querySelectorAll<HTMLElement>('[data-table-slot]')] : []
    )
  }, [root, html])
  return slots
}

function boxMarkup(slot: HTMLElement): string | null {
  const box = slot.previousElementSibling?.cloneNode(true)
  if (!(box instanceof HTMLElement)) return null
  for (const inner of box.querySelectorAll('[data-table-slot]'))
    inner.replaceChildren()
  return box.innerHTML
}

export function TableExpand({
  root,
  html,
  labels,
  onClick,
  onContextMenu
}: {
  root: HTMLElement | null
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
            sx={[
              theme => formattedStyles(theme),
              messageText,
              theme => ({
                flex: 1,
                p: 2,
                overflowX: 'auto',
                overflowY: 'auto',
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
                '& thead th': {
                  position: 'sticky',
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

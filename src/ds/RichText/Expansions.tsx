import { useState, type MouseEvent, type ReactElement } from 'react'

import { CodeExpandButton, CodeExpandDialog } from './CodeExpand'
import { type RichTextProps } from './RichText'
import { TableExpand, type TableExpandLabels } from './TableExpand'

export function Expansions({
  root,
  html,
  pre,
  expandCode,
  expandTable,
  onClick,
  onContextMenu
}: {
  root: HTMLDivElement | null
  html: string
  pre: HTMLPreElement | null
  expandCode: RichTextProps['expandCode']
  expandTable: TableExpandLabels | undefined
  onClick: (event: MouseEvent) => void
  onContextMenu: (event: MouseEvent) => void
}): ReactElement {
  const [code, setCode] = useState<string | null>(null)
  return (
    <>
      {expandTable && html.includes('data-table-slot') ? (
        <TableExpand
          root={root}
          html={html}
          labels={expandTable}
          onClick={onClick}
          onContextMenu={onContextMenu}
        />
      ) : null}
      {expandCode && pre && root ? (
        <CodeExpandButton
          pre={pre}
          host={root}
          label={expandCode.buttonLabel}
          onOpen={setCode}
        />
      ) : null}
      {expandCode && code !== null ? (
        <CodeExpandDialog
          code={code}
          title={expandCode.title}
          closeLabel={expandCode.closeLabel}
          copyLabel={expandCode.copyLabel}
          copiedLabel={expandCode.copiedLabel}
          onCopyRefused={expandCode.onCopyRefused}
          onClose={() => {
            setCode(null)
          }}
        />
      ) : null}
    </>
  )
}

// Local design system: what a message opens in a window of its own, from a
// button over its parts: a code block, a table. Candidate for twake-ui.
import { useState, type MouseEvent, type ReactElement } from 'react'

import { CodeExpandButton, CodeExpandDialog } from './CodeExpand'
import { type RichTextProps } from './RichText'
import { TableExpand, type TableExpandLabels } from './TableExpand'

/**
 * The expand buttons and windows of a formatted message: the button of the
 * code block the pointer is over, and the buttons of its tables. The window
 * of a code block is kept here, not by the hover: moving onto it does not
 * unhover the block. Nothing is drawn for a part whose prop is absent, and
 * the tables are not mounted for a message without a table slot: the
 * typical message pays no extra render for them.
 *
 * @param root The element that holds the sanitised text, and is the
 *   positioned frame of the code button.
 * @param pre The code block under the pointer, if any.
 *
 * Used by: RichText.
 */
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
  /** The HTML shown in `root`. */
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

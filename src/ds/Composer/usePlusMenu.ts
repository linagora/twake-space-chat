import { useEffect, useId, useRef, useState } from 'react'

import {
  filterRows,
  plusRowsOf,
  type PlusRow,
  type PlusSources
} from './plusRows'

/** What the « + » menu holds and does, for the button, the search and the panel. */
export interface PlusMenu {
  isOpen: boolean
  /** The menu has more than the file of the computer: « + » opens a panel. */
  hasPanel: boolean
  /** Of the listbox, for `aria-controls`. */
  id: string
  query: string
  /** The rows the query leaves. */
  rows: readonly PlusRow[]
  /** The row the arrows are on; undefined when none is left. */
  activeRow: PlusRow | undefined
  /** The DOM id of a row. */
  rowId: (row: PlusRow) => string
  toggle: () => void
  /** `refocus`: the focus goes back to the draft (Escape). */
  close: (refocus?: boolean) => void
  search: (query: string) => void
  move: (step: 1 | -1) => void
  run: (row: PlusRow, input: 'pointer' | 'keyboard') => void
}

/**
 * Closes the menu on a press outside the composer and its panel. A listener
 * on the document (outside React), added while the menu is open and removed
 * with it.
 */
function useCloseOnOutsideClick(
  isOpen: boolean,
  setIsOpen: (isOpen: boolean) => void
): void {
  useEffect(() => {
    if (!isOpen) return undefined
    const onPointerDown = (event: PointerEvent): void => {
      const { target } = event
      if (
        target instanceof Element &&
        !target.closest('[data-testid="composer"], [data-plus-panel]')
      )
        setIsOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
    }
  }, [isOpen, setIsOpen])
}

/**
 * The state of the « + » menu with search: open or not, what was typed, the
 * row the arrows are on, and the rows the query leaves.
 *
 * How it works: plain state; the rows are computed while rendering from the
 * sources and the query (never stored). A click outside the composer closes
 * the menu (a listener on the document, removed with the menu). Closed with
 * Escape, an Effect gives the focus back to the draft once its field shows
 * again (`onRefocus`): it synchronises with the DOM focus, outside React.
 *
 * Used by: Composer (the button, the search and the panel read it).
 */
export function usePlusMenu(
  sources: PlusSources,
  onRefocus: () => void
): PlusMenu {
  const id = useId()
  const [isOpen, setIsOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const refocus = useRef(false)
  const all = plusRowsOf(sources)
  const rows = filterRows(all, query)
  const hasPanel = all.some(row => row.id !== 'composer-computer')
  const close = (isRefocusing = false): void => {
    refocus.current = isRefocusing
    setIsOpen(false)
  }
  useEffect(() => {
    if (isOpen || !refocus.current) return
    refocus.current = false
    onRefocus()
  }, [isOpen, onRefocus])
  useCloseOnOutsideClick(isOpen, setIsOpen)
  const activeIndex = Math.min(active, rows.length - 1)
  return {
    isOpen,
    hasPanel,
    id,
    query,
    rows,
    activeRow: rows[activeIndex],
    rowId: row => `${id}-${row.id}`,
    toggle: () => {
      if (isOpen) close()
      else {
        setQuery('')
        setActive(0)
        setIsOpen(true)
      }
    },
    close,
    search: value => {
      setQuery(value)
      setActive(0)
    },
    move: step => {
      if (rows.length === 0) return
      setActive((activeIndex + step + rows.length) % rows.length)
    },
    run: (row, input) => {
      row.run(input)
      close()
    }
  }
}

import { useEffect, useId, useRef, useState } from 'react'

import {
  filterRows,
  plusRowsOf,
  type PlusRow,
  type PlusSources
} from './plusRows'

export interface PlusMenu {
  isOpen: boolean
  hasPanel: boolean
  id: string
  query: string
  rows: readonly PlusRow[]
  activeRow: PlusRow | undefined
  rowId: (row: PlusRow) => string
  toggle: () => void
  close: (refocus?: boolean) => void
  search: (query: string) => void
  move: (step: 1 | -1) => void
  run: (row: PlusRow, input: 'pointer' | 'keyboard') => void
}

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

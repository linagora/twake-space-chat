import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject
} from 'react'

import { hasCommandModifier } from '@/ds/commandModifier'

/** The rows (`treeitem` role) of a tree element, in DOM order */
function rowsOf(tree: HTMLElement | null): HTMLElement[] {
  return Array.from(
    tree?.querySelectorAll<HTMLElement>('[role=treeitem]') ?? []
  )
}

/** Where the arrow keys go from row `at` of `count`, or null for other keys */
function targetRow(key: string, at: number, count: number): number | null {
  if (key === 'ArrowDown') return Math.min(at + 1, count - 1)
  if (key === 'ArrowUp') return Math.max(at - 1, 0)
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  return null
}

/**
 * Roving tabindex of an ARIA tree: one row is in the tab order (`0`), the
 * others at `-1`, and the arrows, Home and End move the focus between the
 * rows. Keeps the focused row in state so React draws the tabindex; the rows
 * are found in the DOM by their `treeitem` role. On mount the focus goes to
 * `initialIndex` (the current row), where a dialog opens with the list.
 * Used by: SpaceTree.
 */
export function useRovingFocus(initialIndex: number): {
  treeRef: RefObject<HTMLDivElement | null>
  activeIndex: number
  onKeyDown: (event: KeyboardEvent) => void
  onRowFocus: (index: number) => void
} {
  const treeRef = useRef<HTMLDivElement | null>(null)
  const [activeIndex, setActiveIndex] = useState(initialIndex)
  // Focus the initial row when the tree mounts. `first` keeps the value of the
  // first render, so a later change of the current row neither re-runs the
  // effect nor steals the focus (empty deps). StrictMode runs the effect twice
  // and the dialog's focus trap hands the focus back to its opener in between:
  // the second run must focus the row again, so nothing is memoised.
  const first = useRef(initialIndex)
  useEffect(() => {
    rowsOf(treeRef.current)[first.current]?.focus()
  }, [])
  const onKeyDown = (event: KeyboardEvent): void => {
    // Alt+↓ and the like are shortcuts of the page, not steps of the tree
    if (hasCommandModifier(event)) return
    const all = rowsOf(treeRef.current)
    const next = targetRow(
      event.key,
      all.indexOf(event.target as HTMLElement),
      all.length
    )
    if (next === null) return
    event.preventDefault()
    all[next]?.focus()
  }
  return { treeRef, activeIndex, onKeyDown, onRowFocus: setActiveIndex }
}

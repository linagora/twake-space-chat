import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject
} from 'react'

import { hasCommandModifier } from '@/ds/commandModifier'

function rowsOf(tree: HTMLElement | null): HTMLElement[] {
  return Array.from(
    tree?.querySelectorAll<HTMLElement>('[role=treeitem]') ?? []
  )
}

function targetRow(key: string, at: number, count: number): number | null {
  if (key === 'ArrowDown') return Math.min(at + 1, count - 1)
  if (key === 'ArrowUp') return Math.max(at - 1, 0)
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  return null
}

export function useRovingFocus(initialIndex: number): {
  treeRef: RefObject<HTMLDivElement | null>
  activeIndex: number
  onKeyDown: (event: KeyboardEvent) => void
  onRowFocus: (index: number) => void
} {
  const treeRef = useRef<HTMLDivElement | null>(null)
  const [activeIndex, setActiveIndex] = useState(initialIndex)
  const first = useRef(initialIndex)
  useEffect(() => {
    rowsOf(treeRef.current)[first.current]?.focus()
  }, [])
  const onKeyDown = (event: KeyboardEvent): void => {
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

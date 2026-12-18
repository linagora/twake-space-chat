import { createVisibleClock, isElement, staticIdOr } from './analyticsCapture'

export type DialogReport = (dialog: string, durationMs: number) => void

export interface DialogWatch {
  setVisible: (isVisible: boolean) => void
  stop: () => void
}

interface PageClock {
  now: () => number
  isVisible: boolean
  report: DialogReport
}

function dialogIdOf(node: Element): string | null {
  return node.classList.contains('MuiDialog-root')
    ? staticIdOr(node.getAttribute('data-testid'))
    : null
}

class OpenDialogs {
  readonly #open = new Map<
    Node,
    { id: string; clock: ReturnType<typeof createVisibleClock> }
  >()
  readonly #page: PageClock

  constructor(page: PageClock) {
    this.#page = { ...page }
  }

  readonly added = (node: Node): void => {
    const id = isElement(node) ? dialogIdOf(node) : null
    if (id === null) return
    this.#open.set(node, {
      id,
      clock: createVisibleClock(this.#page.now, this.#page.isVisible)
    })
  }

  readonly removed = (node: Node): void => {
    const dialog = this.#open.get(node)
    if (!dialog) return
    this.#open.delete(node)
    this.#take(dialog.id, dialog.clock)
  }

  setVisible(isVisible: boolean): void {
    this.#page.isVisible = isVisible
    for (const { id, clock } of this.#open.values()) {
      clock.setVisible(isVisible)
      if (!isVisible) this.#take(id, clock)
    }
  }

  clear(): void {
    this.#open.clear()
  }

  #take(id: string, clock: { take: () => number }): void {
    const durationMs = clock.take()
    if (durationMs > 0) this.#page.report(id, durationMs)
  }
}

export function watchDialogs(win: Window, page: PageClock): DialogWatch {
  const dialogs = new OpenDialogs(page)
  const { MutationObserver: Observer } = win as Window & typeof globalThis
  const observer = new Observer(records => {
    for (const record of records) {
      record.addedNodes.forEach(dialogs.added)
      record.removedNodes.forEach(dialogs.removed)
    }
  })
  const { body } = win.document
  observer.observe(body, { childList: true })
  Array.from(body.children).forEach(dialogs.added)
  return {
    setVisible: isVisible => {
      dialogs.setVisible(isVisible)
    },
    stop: () => {
      observer.disconnect()
      dialogs.clear()
    }
  }
}

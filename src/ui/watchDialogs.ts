import { createVisibleClock, isElement, staticIdOr } from './analyticsCapture'

/** What the page reports of a dialog: its static test id and time seen. */
export type DialogReport = (dialog: string, durationMs: number) => void

export interface DialogWatch {
  /** The page is shown or hidden: a hidden page reports the time seen so far. */
  setVisible: (isVisible: boolean) => void
  stop: () => void
}

interface PageClock {
  now: () => number
  /** Whether the page of Chat is shown: the overlay follows it. */
  isVisible: boolean
  report: DialogReport
}

/**
 * A dialog portalled on the body: the root of a MUI Dialog, which carries its
 * test id. Told by its class, not by a `role=dialog` inside: the root of the
 * app holds the floating windows (`ds/FloatingWindow`, `ds/CallWindow`), and
 * the body of the overlay docks them, popovers too (`ds/ReactionChips`).
 */
function dialogIdOf(node: Element): string | null {
  return node.classList.contains('MuiDialog-root')
    ? staticIdOr(node.getAttribute('data-testid'))
    : null
}

/** The dialogs open on one body, each with the clock of its visible time. */
class OpenDialogs {
  readonly #open = new Map<
    Node,
    { id: string; clock: ReturnType<typeof createVisibleClock> }
  >()
  readonly #page: PageClock

  constructor(page: PageClock) {
    this.#page = { ...page }
  }

  /** A child added to the body: timed when it holds a dialog. */
  readonly added = (node: Node): void => {
    const id = isElement(node) ? dialogIdOf(node) : null
    if (id === null) return
    this.#open.set(node, {
      id,
      clock: createVisibleClock(this.#page.now, this.#page.isVisible)
    })
  }

  /** A child removed from the body: a dialog closed reports its time. */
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

  // Nothing when no time was seen: closed while hidden, after its report
  #take(id: string, clock: { take: () => number }): void {
    const durationMs = clock.take()
    if (durationMs > 0) this.#page.report(id, durationMs)
  }
}

/**
 * Times every dialog shown on the body of `win`, the page of Chat or the
 * overlay of Twake Space (D111), and reports each once it is closed. Only the
 * children of the body are watched, never its subtree: MUI portals every
 * dialog there, and a watch of the whole page would run on every render.
 *
 * Used by: usePageCapture (for PageViews).
 */
export function watchDialogs(win: Window, page: PageClock): DialogWatch {
  const dialogs = new OpenDialogs(page)
  // The observer of that window: the overlay is another realm. A window holds
  // the globals of its realm, which the `Window` type of TypeScript omits
  const { MutationObserver: Observer } = win as Window & typeof globalThis
  const observer = new Observer(records => {
    for (const record of records) {
      record.addedNodes.forEach(dialogs.added)
      record.removedNodes.forEach(dialogs.removed)
    }
  })
  const { body } = win.document
  observer.observe(body, { childList: true })
  // Already open when the watch starts (the overlay connected late)
  Array.from(body.children).forEach(dialogs.added)
  return {
    setVisible: isVisible => {
      dialogs.setVisible(isVisible)
    },
    // ponytail: a dialog still open is dropped, not reported; it only
    // happens when the overlay connects while one is shown
    stop: () => {
      observer.disconnect()
      dialogs.clear()
    }
  }
}

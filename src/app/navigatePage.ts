/** Leaves for another page; one seam so that the specs can watch it. */
export function assignPage(url: string): void {
  window.location.assign(url)
}

/** Same, replacing the entry of the history: Back does not return here. */
export function replacePage(url: string): void {
  window.location.replace(url)
}

// @ts-check
/**
 * Layout defects a user sees, found in the page: the layout counterpart of
 * axe in tests/a11y.ts. `expectSaneLayout` (tests/layout.ts) runs it through
 * `browser.evaluate`; for now only tests/responsive.e2e.ts calls it, so that
 * a false positive of a check nobody has run yet fails one file of the
 * nightly, not the whole suite.
 *
 * Plain JavaScript on purpose, one function with nothing outside it: the
 * runner sends its source to the page as it is, and a developer can paste it
 * (from `async function` on) into the DevTools console of the dev server and
 * run `await findLayoutDefects()`.
 *
 * It returns one line per defect, `<what> <box>: <reason>`, where <what> is
 * the role or tag, the accessible name and the test id, and <box> is
 * `@x,y width×height` in CSS pixels of the viewport:
 * 1. `overflows horizontally`: the document, or a container that scrolls,
 *    is wider than its box (scrollWidth > clientWidth + 1, as the reflow of
 *    WCAG 1.4.10 asks). A container with nothing to scroll down (a strip of
 *    chips, of picked files, a code block) scrolls sideways by design and is
 *    left out, as are text fields (a long line of the composer scrolls).
 * 2. `overlaps <other>`: two visible controls whose boxes intersect by more
 *    than 1 px. Left out: a control inside the other (an icon button in a
 *    row); a control and a floating layer above or below it, since a
 *    tooltip, a menu, a popover, a dialog, a list of choices, a snackbar, a
 *    sticky or fixed bar, or anything placed absolutely with a z-index (the
 *    side pane floating over the conversation from 769 px, D220, the hover
 *    reactions of a message) covers what is under it on purpose: controls
 *    are only compared within the same layer; a control placed absolutely in
 *    the room the other keeps free with its padding (MUI's secondary action
 *    of a list row); a control partly scrolled out of its container, with
 *    whatever sits over the cut edge (the « › » over the last chip of the
 *    filter strip, a scroll hint); a focusable scroll container (the
 *    timeline), a region things float over, not a control.
 * 3. `clips its text without an ellipsis`: an element with text of its own,
 *    overflow hidden or clip, text wider than its box, and text-overflow
 *    other than ellipsis. Visually hidden text (1 px boxes for screen
 *    readers) is left out.
 * 4. `is outside the viewport`: a control that sticks out of the viewport by
 *    more than 1 px while no container around it scrolls (nor the page, for
 *    the vertical direction): nobody can reach it.
 * Everywhere, what is not rendered is left out: display none, visibility
 * hidden, opacity 0 (MUI hides the real input of a switch that way), boxes
 * under 2 px, `inert` subtrees.
 *
 * Ceilings, each a miss rather than a false alarm:
 * - a box is clipped by every ancestor whose overflow is not visible, even
 *   one an absolutely placed box escapes in CSS;
 * - a vertical list too short to scroll down is taken for a strip (rule 1);
 * - a control placed absolutely with a z-index is a layer of its own, so its
 *   collision with a neighbour is never reported (rule 2);
 * - a control partly scrolled out (a row half under the edge of a list) is
 *   compared with nothing (rule 2);
 * - text clipped by an ancestor rather than by its own element (rule 3).
 *
 * @returns {Promise<string[]>}
 */
export async function findLayoutDefects() {
  // Measured once still: what slides or fades in, measured at its end (a
  // spinner turns for ever: only the animations that end), then two frames
  // for a layout a resize has just changed
  await Promise.all(
    document
      .getAnimations()
      .filter(
        animation => animation.effect?.getComputedTiming().endTime !== Infinity
      )
      .map(animation => animation.finished.catch(() => undefined))
  )
  await new Promise(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(resolve))
  )

  const INTERACTIVE =
    'button, a[href], input, textarea, select, [role="button"], [tabindex]:not([tabindex="-1"])'
  const FLOATING =
    '[role="tooltip"], [role="menu"], [role="dialog"], [role="alertdialog"], [role="listbox"], .MuiPopper-root, .MuiPopover-root, .MuiModal-root, .MuiSnackbar-root'
  const FIELDS = ['INPUT', 'TEXTAREA', 'SELECT']
  const SCROLLS = ['auto', 'scroll']
  const CLIPS = ['hidden', 'clip']
  const root = document.documentElement
  const viewport = { width: root.clientWidth, height: root.clientHeight }
  const defects = /** @type {string[]} */ ([])

  /** Content wider than its box: a horizontal scroll (RGAA 10.11). */
  const overflowsWidth = (/** @type {Element} */ element) =>
    element.scrollWidth > element.clientWidth + 1

  const rendered = (/** @type {Element} */ element) => {
    const box = element.getBoundingClientRect()
    return (
      box.width >= 2 &&
      box.height >= 2 &&
      !element.closest('[inert]') &&
      (!element.checkVisibility ||
        element.checkVisibility({
          opacityProperty: true,
          visibilityProperty: true
        }))
    )
  }

  const textOf = (/** @type {string | null | undefined} */ text) =>
    (text ?? '').replace(/\s+/g, ' ').trim().slice(0, 40)

  const describe = (/** @type {Element} */ element) => {
    const labelledBy = element.getAttribute('aria-labelledby')
    const name = textOf(
      element.getAttribute('aria-label') ||
        (labelledBy &&
          labelledBy
            .split(/\s+/)
            .map(id => document.getElementById(id)?.textContent ?? '')
            .join(' ')) ||
        element.textContent ||
        element.getAttribute('title') ||
        element.getAttribute('placeholder')
    )
    const testId = element.getAttribute('data-testid')
    const box = element.getBoundingClientRect()
    return `${element.getAttribute('role') || element.tagName.toLowerCase()}${
      name ? ` "${name}"` : ''
    }${testId ? ` [data-testid=${testId}]` : ''} @${String(
      Math.round(box.x)
    )},${String(Math.round(box.y))} ${String(Math.round(box.width))}×${String(
      Math.round(box.height)
    )}`
  }

  /**
   * The part of the box its clipping ancestors leave visible, and whether a
   * container that scrolls cuts it (a chip half scrolled out of its strip).
   */
  const visibleBox = (/** @type {Element} */ element) => {
    const box = element.getBoundingClientRect()
    let { left, top, right, bottom } = box
    let isScrolledOut = false
    for (
      let node = element.parentElement;
      node && node !== root;
      node = node.parentElement
    ) {
      const style = getComputedStyle(node)
      if (style.overflowX === 'visible' && style.overflowY === 'visible')
        continue
      const clip = node.getBoundingClientRect()
      if (
        (SCROLLS.includes(style.overflowX) ||
          SCROLLS.includes(style.overflowY)) &&
        (clip.left > box.left + 1 ||
          clip.top > box.top + 1 ||
          clip.right < box.right - 1 ||
          clip.bottom < box.bottom - 1)
      )
        isScrolledOut = true
      left = Math.max(left, clip.left)
      top = Math.max(top, clip.top)
      right = Math.min(right, clip.right)
      bottom = Math.min(bottom, clip.bottom)
    }
    return { left, top, right, bottom, isScrolledOut }
  }

  /**
   * @param {{ left: number, top: number, right: number, bottom: number }} a
   * @param {{ left: number, top: number, right: number, bottom: number }} b
   */
  const intersect = (a, b) =>
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
      ? {
          left: Math.max(a.left, b.left),
          top: Math.max(a.top, b.top),
          right: Math.min(a.right, b.right),
          bottom: Math.min(a.bottom, b.bottom)
        }
      : null

  /** The box inside the border and the padding. */
  const contentBox = (/** @type {Element} */ element) => {
    const box = element.getBoundingClientRect()
    const style = getComputedStyle(element)
    const px = (/** @type {string} */ value) => parseFloat(value) || 0
    return {
      left: box.left + px(style.borderLeftWidth) + px(style.paddingLeft),
      top: box.top + px(style.borderTopWidth) + px(style.paddingTop),
      right: box.right - px(style.borderRightWidth) - px(style.paddingRight),
      bottom: box.bottom - px(style.borderBottomWidth) - px(style.paddingBottom)
    }
  }

  const isScrollContainer = (/** @type {Element} */ element) => {
    const style = getComputedStyle(element)
    return (
      SCROLLS.includes(style.overflowX) || SCROLLS.includes(style.overflowY)
    )
  }

  /** The floating layer the element is drawn on, the page when none. */
  const layerOf = (/** @type {Element} */ element) => {
    for (
      let node = /** @type {Element | null} */ (element);
      node && node !== root;
      node = node.parentElement
    ) {
      if (node.matches(FLOATING)) return node
      const style = getComputedStyle(node)
      if (
        style.position === 'fixed' ||
        style.position === 'sticky' ||
        (style.position === 'absolute' && style.zIndex !== 'auto')
      )
        return node
    }
    return root
  }

  // 1. Horizontal overflow, of the page and of what scrolls
  if (overflowsWidth(root))
    defects.push(
      `document: overflows horizontally (scrollWidth ${String(
        root.scrollWidth
      )} > clientWidth ${String(root.clientWidth)})`
    )
  for (const element of Array.from(document.body.querySelectorAll('*'))) {
    if (
      FIELDS.includes(element.tagName) ||
      // Only a scroll bar across: a side pane hides what pokes out sideways
      !SCROLLS.includes(getComputedStyle(element).overflowX) ||
      !rendered(element) ||
      !overflowsWidth(element) ||
      element.scrollHeight <= element.clientHeight + 1
    )
      continue
    defects.push(
      `${describe(element)}: overflows horizontally (scrollWidth ${String(
        element.scrollWidth
      )} > clientWidth ${String(element.clientWidth)})`
    )
  }

  // 2. Controls over each other, within one layer
  const controls = Array.from(document.querySelectorAll(INTERACTIVE))
    .filter(element => rendered(element) && !isScrollContainer(element))
    .map(element => ({
      element,
      box: visibleBox(element),
      layer: layerOf(element)
    }))
    .filter(({ box }) => box.right - box.left > 1 && box.bottom - box.top > 1)
  /**
   * Placed absolutely in the room the other keeps free with its padding.
   * @param {Element} floating
   * @param {Element} other
   * @param {{ left: number, top: number, right: number, bottom: number }} overlap
   */
  const sitsInReservedRoom = (floating, other, overlap) =>
    getComputedStyle(floating).position === 'absolute' &&
    !intersect(overlap, contentBox(other))
  controls.forEach((a, index) => {
    for (const b of controls.slice(index + 1)) {
      if (
        a.layer !== b.layer ||
        // Cut by the edge of what scrolls: an arrow over that edge hints
        // there is more (the « › » of the filter chips), the rest of the
        // control comes into view by scrolling
        a.box.isScrolledOut ||
        b.box.isScrolledOut ||
        a.element.contains(b.element) ||
        b.element.contains(a.element)
      )
        continue
      const overlap = intersect(a.box, b.box)
      if (
        !overlap ||
        sitsInReservedRoom(a.element, b.element, overlap) ||
        sitsInReservedRoom(b.element, a.element, overlap)
      )
        continue
      defects.push(`${describe(a.element)}: overlaps ${describe(b.element)}`)
    }
  })

  // 3. Text cut off without an ellipsis
  for (const element of Array.from(document.body.querySelectorAll('*'))) {
    if (
      FIELDS.includes(element.tagName) ||
      !Array.from(element.childNodes).some(
        node => node.nodeType === Node.TEXT_NODE && textOf(node.textContent)
      )
    )
      continue
    const style = getComputedStyle(element)
    if (
      !CLIPS.includes(style.overflowX) ||
      style.textOverflow === 'ellipsis' ||
      !overflowsWidth(element) ||
      !rendered(element)
    )
      continue
    defects.push(
      `${describe(element)}: clips its text without an ellipsis (scrollWidth ${String(
        element.scrollWidth
      )} > clientWidth ${String(element.clientWidth)})`
    )
  }

  // 4. Controls out of reach, outside the viewport with nothing to scroll
  const pageScrollsDown = root.scrollHeight > root.clientHeight + 1
  for (const element of Array.from(document.querySelectorAll(INTERACTIVE))) {
    if (!rendered(element)) continue
    const box = element.getBoundingClientRect()
    const outSideways = box.left < -1 || box.right > viewport.width + 1
    const outDown =
      !pageScrollsDown && (box.top < -1 || box.bottom > viewport.height + 1)
    if (!outSideways && !outDown) continue
    let scrolls = false
    for (
      let node = element.parentElement;
      node && node !== root && !scrolls;
      node = node.parentElement
    )
      scrolls = isScrollContainer(node)
    if (scrolls) continue
    defects.push(
      `${describe(element)}: is outside the viewport (${String(
        viewport.width
      )}×${String(viewport.height)})`
    )
  }

  // A broken layout can list hundreds: the first ones are enough to start
  return defects.length > 30
    ? [...defects.slice(0, 30), `… and ${String(defects.length - 30)} more`]
    : defects
}

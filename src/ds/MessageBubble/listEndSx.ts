// A body that ends with a list: the status room goes after the last item, not
// after the list, which would leave the status alone under it (Clément,
// 2026-12-15)
const LIST = ':is(ul, ol)'
const LAST_ITEM = `li:last-child:not(:has(> ${LIST}:last-child))`

/** Matches a text box whose last child is a list. */
export const ENDS_WITH_LIST = `:has(> ${LIST}:last-child)`

/**
 * The selectors of the deepest last item of a list that ends a text box.
 *
 * How it works: CSS cannot say "every ancestor is a last child" for any depth,
 * so the chain is written out for three levels of nesting; a deeper list gets
 * no room, and its status falls back to the bottom right.
 *
 * Used by: `FlatText`, which gives each the `::after` that reserves the room.
 *
 * @param textBox Selector of the text box the list ends ('' for the body).
 * @param room The style of the empty `::after` that reserves the room.
 */
export function lastItemSx(
  textBox: string,
  room: object
): Record<string, object> {
  const sx: Record<string, object> = {}
  for (const depth of [1, 2, 3]) {
    const nest = ` > li:last-child > ${LIST}:last-child`.repeat(depth - 1)
    sx[
      `& > [dir] ${textBox} > ${LIST}:last-child${nest} > ${LAST_ITEM}::after`
    ] = room
  }
  return sx
}

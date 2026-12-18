const LIST = ':is(ul, ol)'
const LAST_ITEM = `li:last-child:not(:has(> ${LIST}:last-child))`

export const ENDS_WITH_LIST = `:has(> ${LIST}:last-child)`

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

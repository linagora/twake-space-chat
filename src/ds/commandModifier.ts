export const hasCommandModifier = (event: {
  altKey: boolean
  ctrlKey: boolean
  metaKey: boolean
}): boolean => event.altKey || event.ctrlKey || event.metaKey

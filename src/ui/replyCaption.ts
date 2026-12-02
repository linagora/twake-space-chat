import { type Translate } from './useI18n'

/** Stands for the name while the sentence is translated. */
const NAME = '\u0000'

/**
 * What a screen reader says before the message answered, « Reply to {name} »,
 * hidden from the eye (the ghost draws the name itself, in bold). Cut around
 * the name so that the name gets a box of its own (a name in Arabic or Hebrew
 * keeps its order). With no name known, « Reply » alone.
 *
 * Used by: `MessageItem`, `ImageAlbum`.
 */
export function replyCaption(
  t: Translate,
  name: string
): { author: string; lead: string; trail: string } {
  if (!name) return { author: '', lead: t('chat.reply'), trail: '' }
  const [lead = '', trail = ''] = t('chat.replyTo', { name: NAME }).split(NAME)
  return { author: name, lead, trail }
}

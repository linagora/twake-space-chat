import { type Translate } from './useI18n'

const NAME = '\u0000'

export function replyCaption(
  t: Translate,
  name: string
): { author: string; lead: string; trail: string } {
  if (!name) return { author: '', lead: t('chat.reply'), trail: '' }
  const [lead = '', trail = ''] = t('chat.replyTo', { name: NAME }).split(NAME)
  return { author: name, lead, trail }
}

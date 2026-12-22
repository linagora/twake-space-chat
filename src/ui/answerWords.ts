import { type SupportedLanguage } from '@/app/languages'

export type YesOrNo = 'yes' | 'no'

export function answerWord(
  answer: YesOrNo,
  language: SupportedLanguage
): string {
  if (language === 'fr') return answer === 'yes' ? 'oui' : 'non'
  return answer
}

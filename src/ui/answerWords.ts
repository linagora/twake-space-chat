import { type SupportedLanguage } from '@/app/languages'

/** What a button under the question of the assistant answers. */
export type YesOrNo = 'yes' | 'no'

/**
 * What the user types to answer the question of the assistant (D96):
 * « oui » and « non » in French, « yes » and « no » in any other language.
 */
export function answerWord(
  answer: YesOrNo,
  language: SupportedLanguage
): string {
  if (language === 'fr') return answer === 'yes' ? 'oui' : 'non'
  return answer
}

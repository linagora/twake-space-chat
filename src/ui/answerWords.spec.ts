import { SUPPORTED_LANGUAGES } from '@/app/languages'

import { answerWord } from './answerWords'

describe('answerWord', () => {
  it('answers « oui » or « non » in French', () => {
    expect([answerWord('yes', 'fr'), answerWord('no', 'fr')]).toEqual([
      'oui',
      'non'
    ])
  })

  it.each(SUPPORTED_LANGUAGES.filter(language => language !== 'fr'))(
    'answers « yes » or « no » in %s',
    language => {
      expect([answerWord('yes', language), answerWord('no', language)]).toEqual(
        ['yes', 'no']
      )
    }
  )
})

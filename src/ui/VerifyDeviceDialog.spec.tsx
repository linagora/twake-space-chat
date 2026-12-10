/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp } from '@/test/renderInChatApp'

import { VerifyDeviceDialog } from './VerifyDeviceDialog'

/*
 * Need of 2026-12-03 (Emil audit, mobile-native §4): the recovery key is a
 * string of letters and digits in groups, not words. A phone keyboard that
 * capitalises it, corrects it or underlines it turns a right key into a
 * wrong one.
 */

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

describe('VerifyDeviceDialog, the recovery key on a phone keyboard', () => {
  it('is not capitalised, corrected or underlined', () => {
    renderInChatApp(
      <VerifyDeviceDialog open onClose={() => undefined} />,
      new InMemoryChatRepository({})
    )

    const field = screen.getByTestId('recovery-key')
    expect({
      autocapitalize: field.getAttribute('autocapitalize'),
      autocorrect: field.getAttribute('autocorrect'),
      spellcheck: field.getAttribute('spellcheck')
    }).toEqual({
      autocapitalize: 'none',
      autocorrect: 'off',
      spellcheck: 'false'
    })
  })
})

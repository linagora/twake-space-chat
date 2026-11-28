/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react'

import { getFeedbackService } from '@/app/errorReporting'

import { FeedbackButton } from './FeedbackButton'

jest.mock('@/app/errorReporting', () => ({ getFeedbackService: jest.fn() }))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'fr' })
}))
jest.mock('@linagora/twake-mui', () => ({
  useColorScheme: () => ({ colorScheme: 'dark' })
}))
jest.mock('@linagora/twake-feedback', () => ({
  getFeedbackLabels: (lang: string) => ({ formTitle: `title-${lang}` }),
  FeedbackButton: ({
    attach,
    storageKey,
    bottomOffset
  }: {
    attach: (el: HTMLElement) => () => void
    storageKey: string
    bottomOffset: number
  }) => (
    <button
      data-testid="shared-button"
      data-key={storageKey}
      data-offset={bottomOffset}
      ref={el => {
        if (el) return attach(el)
        return undefined
      }}
    />
  )
}))

// The round « @ » and « ↓ » buttons of the timeline (ds/Timeline/FloatingButtons):
// 16 px from the bottom of the list, which ends on the composer, one above the
// other with a gap of 12 px (spacing 1.5). Each is an IconAction, an IconButton
// of size « large » by the default of twake-mui: 12 px of padding around an
// icon of 24 px
const COMPOSER = 80
const FLOATING_BOTTOM = 16
const FLOATING_GAP = 12
const ICON_ACTION = 12 + 24 + 12
const ABOVE_FLOATING_BUTTONS =
  COMPOSER + FLOATING_BOTTOM + ICON_ACTION + FLOATING_GAP + ICON_ACTION

const enabledFeedback = (): {
  attach: jest.Mock
  setColorScheme: jest.Mock
} => ({ attach: jest.fn(() => jest.fn()), setColorScheme: jest.fn() })

describe('FeedbackButton', () => {
  it('shows nothing when the feedback is not enabled', () => {
    jest.mocked(getFeedbackService).mockReturnValue(null)

    render(<FeedbackButton />)
    expect(screen.queryByTestId('shared-button')).toBe(null)
  })

  it('plugs the form with the labels of the language and the theme of the app, and detaches it', () => {
    const detach = jest.fn()
    const feedback = {
      attach: jest.fn(() => detach),
      setColorScheme: jest.fn()
    }
    jest.mocked(getFeedbackService).mockReturnValue(feedback)

    const { unmount } = render(<FeedbackButton />)

    const button = screen.getByTestId('shared-button')
    expect(button.dataset.key).toBe('twake-chat')
    expect(Number(button.dataset.offset)).toBeGreaterThan(0)
    expect(feedback.attach).toHaveBeenCalledWith(button, {
      formTitle: 'title-fr'
    })
    expect(feedback.setColorScheme).toHaveBeenCalledWith('dark')
    unmount()
    expect(detach).toHaveBeenCalledTimes(1)
  })

  it('starts above the « @ » and « ↓ » buttons of the conversation, never over them (#1387)', () => {
    jest.mocked(getFeedbackService).mockReturnValue(enabledFeedback())

    render(<FeedbackButton />)

    const offset = Number(screen.getByTestId('shared-button').dataset.offset)
    expect(offset).toBeGreaterThanOrEqual(ABOVE_FLOATING_BUTTONS)
  })
})

/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { SummaryRangeDialog } from './SummaryRangeDialog'

// « Custom range… » of the Summarize menu: a small dialog, From / To (dates
// up to today, From not after To), Cancel / Summarize.

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const today = new Date().toLocaleDateString('sv')

function renderDialog(): { onConfirm: jest.Mock; onClose: jest.Mock } {
  const onConfirm = jest.fn()
  const onClose = jest.fn()
  renderWithTheme(
    <SummaryRangeDialog open onClose={onClose} onConfirm={onConfirm} />
  )
  return { onConfirm, onClose }
}
const field = (name: string): HTMLInputElement =>
  screen.getByLabelText(name) as HTMLInputElement
const type = (name: string, value: string): void => {
  fireEvent.change(field(name), { target: { value } })
}
const summarize = (): HTMLElement =>
  screen.getByRole('button', { name: 'summary.confirm' })

describe('the dialog « Summarize a period »', () => {
  it('is titled and has From and To dates, neither allowed after today', () => {
    renderDialog()
    expect(
      screen.getByRole('dialog', { name: 'summary.dialogTitle' })
    ).toBeTruthy()
    expect(field('summary.from').max).toBe(today)
    expect(field('summary.to').max).toBe(today)
  })

  it('cannot summarize while a date is empty', () => {
    renderDialog()
    expect((summarize() as HTMLButtonElement).disabled).toBe(true)
    type('summary.from', '2026-12-01')
    expect((summarize() as HTMLButtonElement).disabled).toBe(true)
  })

  it('cannot summarize while From is after To', () => {
    renderDialog()
    type('summary.from', '2026-12-10')
    type('summary.to', '2026-12-05')
    expect((summarize() as HTMLButtonElement).disabled).toBe(true)
  })

  it('gives the range on Summarize, From equal to To being fine', () => {
    const { onConfirm } = renderDialog()
    type('summary.from', '2026-12-05')
    type('summary.to', '2026-12-05')
    fireEvent.click(summarize())
    expect(onConfirm).toHaveBeenCalledWith({
      from: '2026-12-05',
      to: '2026-12-05'
    })
  })

  it('Cancel closes without a range', () => {
    const { onConfirm, onClose } = renderDialog()
    type('summary.from', '2026-12-01')
    type('summary.to', '2026-12-05')
    fireEvent.click(screen.getByRole('button', { name: 'common.cancel' }))
    expect(onClose).toHaveBeenCalled()
    expect(onConfirm).not.toHaveBeenCalled()
  })
})

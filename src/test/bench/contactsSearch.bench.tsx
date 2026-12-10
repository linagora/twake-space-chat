/** @jest-environment jsdom */
// Bench of #1356: the time of one key typed in the search of Contacts, with
// 800 people. Not a spec (no `.spec`): the normal run skips it. Run:
//   npx jest --testMatch '**/*.bench.tsx' src/test/bench
import { act, cleanup, fireEvent, screen } from '@testing-library/react'

import { addressBook, renderContactsBook } from '../renderContactsBook'

jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useLocation: () => ({ pathname: '/contacts' })
}))
jest.mock('@/ui/AppFrame', () => ({ FramedShell: () => null }))

const RUNS = 5
const KEYS = [
  'P',
  'Pe',
  'Per',
  'Pers',
  'Perso',
  'Person',
  'Person ',
  'Person 1'
]

const median = (values: number[]): number =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0

jest.setTimeout(600_000)

it('prints the median time of a key in the search of 800 people', async () => {
  const perRun: number[] = []
  for (let run = 0; run < RUNS; run++) {
    renderContactsBook(addressBook(800))
    await screen.findAllByTestId('contact')
    const field = screen.getByTestId('contacts-search')
    const times: number[] = []
    for (const value of KEYS) {
      const start = performance.now()
      fireEvent.change(field, { target: { value } })
      times.push(performance.now() - start)
      await act(async () => {
        await new Promise(resolve => setTimeout(resolve, 20))
      })
    }
    perRun.push(median(times))
    console.info(
      `run ${String(run + 1)}: median ${median(times).toFixed(0)} ms, max ${Math.max(...times).toFixed(0)} ms`
    )
    cleanup()
  }
  console.info(
    `median of ${String(RUNS)} runs: ${median(perRun).toFixed(0)} ms per key (800 people)`
  )
})

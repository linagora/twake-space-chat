import { type Presence } from '@/application/ports/Presence'

import { pausedWhileHidden, type VisiblePage } from './pausedWhileHidden'

function makePage(): VisiblePage & { setHidden: (hidden: boolean) => void } {
  let onChange: () => void = () => undefined
  const page = {
    hidden: false,
    addEventListener: (_: string, listener: () => void) => {
      onChange = listener
    },
    removeEventListener: () => {
      onChange = () => undefined
    },
    setHidden: (hidden: boolean) => {
      page.hidden = hidden
      onChange()
    }
  }
  return page
}

describe('pausedWhileHidden', () => {
  it('listens only while the page is visible', () => {
    let listening = 0
    const inner: Presence = {
      fetchStatus: () => Promise.resolve(null),
      fetchPresence: () => Promise.resolve(null),
      saveStatus: () => Promise.resolve({ ok: true }),
      savePreset: () => Promise.resolve({ ok: true }),
      subscribe: () => {
        listening += 1
        return () => {
          listening -= 1
        }
      }
    }
    const page = makePage()
    const unsubscribe = pausedWhileHidden(inner, page).subscribe(
      () => undefined
    )
    expect(listening).toBe(1)
    page.setHidden(true)
    expect(listening).toBe(0)
    page.setHidden(false)
    expect(listening).toBe(1)
    unsubscribe()
    expect(listening).toBe(0)
  })
})

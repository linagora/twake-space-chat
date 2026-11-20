/** @jest-environment jsdom */
import type * as Library from '@testing-library/react/pure'

import type * as Preferences from './shortcutPreferences'

/*
 * The keys the user chose are kept on this device (Clément, 2026-11-20), in
 * the storage of the browser under `twake-chat.shortcuts`, as the display
 * choices are. A storage the browser blocks or that holds junk gives the
 * default keys, never a broken screen.
 */

const KEY = 'twake-chat.shortcuts'
const ALT_N = { code: 'KeyN', mod: false, alt: true, shift: false }
const ALT_DOWN = { code: 'ArrowDown', mod: false, alt: true, shift: false }
const MOD_K = { code: 'KeyK', mod: true, alt: false, shift: false }

type Page = typeof Preferences & Pick<typeof Library, 'act' | 'renderHook'>
const unmounts: (() => void)[] = []

/**
 * The store as a page that just loaded finds it, with the React of that
 * page: a fresh store module brings a fresh React, which the hooks rendered
 * with the React of another load could not use.
 */
async function load(): Promise<Page> {
  jest.resetModules()
  const store = await import('./shortcutPreferences')
  // `pure`: no afterEach registered from inside a test
  const library = await import('@testing-library/react/pure')
  unmounts.push(library.cleanup)
  return { ...store, act: library.act, renderHook: library.renderHook }
}

beforeEach(() => {
  jest.restoreAllMocks()
  localStorage.clear()
})
afterEach(() => {
  unmounts.splice(0).forEach(unmount => {
    unmount()
  })
})

describe('the shortcuts of this device', () => {
  it('starts on the default keys', async () => {
    const { useShortcuts, renderHook } = await load()

    const { result } = renderHook(() => useShortcuts())

    expect(result.current.nextRoom).toEqual(ALT_DOWN)
    expect(result.current.openSpotchat).toEqual(MOD_K)
  })

  it('shows a key saved at once, without a reload', async () => {
    const { useShortcuts, saveShortcut, renderHook, act } = await load()
    const { result } = renderHook(() => useShortcuts())

    act(() => {
      saveShortcut('nextRoom', ALT_N)
    })

    expect(result.current.nextRoom).toEqual(ALT_N)
    expect(result.current.openSpotchat).toEqual(MOD_K)
  })

  it('keeps a key saved for the next visit', async () => {
    const first = await load()
    first.saveShortcut('nextRoom', ALT_N)

    const { useShortcuts, renderHook } = await load()
    const { result } = renderHook(() => useShortcuts())

    expect(result.current.nextRoom).toEqual(ALT_N)
  })

  it('reads the keys a former visit stored', async () => {
    localStorage.setItem(KEY, JSON.stringify({ nextRoom: ALT_N }))
    const { useShortcuts, renderHook } = await load()

    const { result } = renderHook(() => useShortcuts())

    expect(result.current.nextRoom).toEqual(ALT_N)
    expect(result.current.previousRoom).toEqual({
      code: 'ArrowUp',
      mod: false,
      alt: true,
      shift: false
    })
  })

  it('gives an action its default key back, for this visit and the next', async () => {
    const first = await load()
    const { result } = first.renderHook(() => first.useShortcuts())
    first.act(() => {
      first.saveShortcut('nextRoom', ALT_N)
    })

    first.act(() => {
      first.resetShortcut('nextRoom')
    })

    expect(result.current.nextRoom).toEqual(ALT_DOWN)
    const again = await load()
    expect(
      again.renderHook(() => again.useShortcuts()).result.current.nextRoom
    ).toEqual(ALT_DOWN)
  })

  it('gives the defaults when the storage holds no JSON', async () => {
    localStorage.setItem(KEY, '{not json')
    const { useShortcuts, renderHook } = await load()

    const { result } = renderHook(() => useShortcuts())

    expect(result.current.nextRoom).toEqual(ALT_DOWN)
  })

  it('gives the defaults when the browser blocks the storage', async () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    const { useShortcuts, renderHook } = await load()

    const { result } = renderHook(() => useShortcuts())

    expect(result.current.nextRoom).toEqual(ALT_DOWN)
  })

  it('saves without an error when the browser refuses to write', async () => {
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    const { saveShortcut, resetShortcut } = await load()

    expect(() => {
      saveShortcut('nextRoom', ALT_N)
      resetShortcut('nextRoom')
    }).not.toThrow()
  })
})

/*
 * Keys changed in one tab apply in the other tabs, without a reload
 * (Clément, 2026-11-20). The browser tells the other tabs with a `storage`
 * event, never the tab that wrote: here « another tab » writes the storage,
 * then the event comes.
 */
describe('the shortcuts changed in another tab', () => {
  const writeFromAnotherTab = (key: string, value: string): void => {
    localStorage.setItem(key, value)
    window.dispatchEvent(
      new StorageEvent('storage', {
        key,
        newValue: value,
        storageArea: localStorage
      })
    )
  }

  it('shows the key saved in another tab, without a reload', async () => {
    const { useShortcuts, renderHook, act } = await load()
    const { result } = renderHook(() => useShortcuts())

    act(() => {
      writeFromAnotherTab(KEY, JSON.stringify({ nextRoom: ALT_N }))
    })

    expect(result.current.nextRoom).toEqual(ALT_N)
    expect(result.current.openSpotchat).toEqual(MOD_K)
  })

  it('gives the default back when another tab resets the key', async () => {
    localStorage.setItem(KEY, JSON.stringify({ nextRoom: ALT_N }))
    const { useShortcuts, renderHook, act } = await load()
    const { result } = renderHook(() => useShortcuts())
    expect(result.current.nextRoom).toEqual(ALT_N)

    act(() => {
      writeFromAnotherTab(KEY, JSON.stringify({ nextRoom: ALT_DOWN }))
    })

    expect(result.current.nextRoom).toEqual(ALT_DOWN)
  })

  it('changes nothing on a storage event for another key', async () => {
    const { useShortcuts, renderHook, act } = await load()
    const { result } = renderHook(() => useShortcuts())
    const before = result.current

    act(() => {
      // The shortcuts changed under the key too: only its own event counts
      localStorage.setItem(KEY, JSON.stringify({ nextRoom: ALT_N }))
      writeFromAnotherTab('twake-chat.display', '{"compact":true}')
    })

    expect(result.current.nextRoom).toEqual(ALT_DOWN)
    expect(result.current).toBe(before)
  })

  it('gives the defaults when another tab leaves no JSON', async () => {
    localStorage.setItem(KEY, JSON.stringify({ nextRoom: ALT_N }))
    const { useShortcuts, renderHook, act } = await load()
    const { result } = renderHook(() => useShortcuts())

    act(() => {
      writeFromAnotherTab(KEY, '{not json')
    })

    expect(result.current.nextRoom).toEqual(ALT_DOWN)
  })
})

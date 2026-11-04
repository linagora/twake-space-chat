/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { MenuList } from '@linagora/twake-mui'

import { renderWithTheme } from '@/test/renderWithTheme'

import { CallDeviceMenu, type CallDeviceList } from './CallDeviceMenu'

jest.mock('../useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))
jest.mock('@linagora/twake-icons', () => ({ Icon: () => null }))

const MICROPHONES: CallDeviceList = {
  kind: 'audioinput',
  devices: [
    { id: 'mac', label: 'Mac mic' },
    { id: 'usb', label: 'USB mic' }
  ],
  activeId: 'usb'
}
const OUTPUTS: CallDeviceList = {
  kind: 'audiooutput',
  devices: [{ id: 'hp', label: 'Headphones' }],
  activeId: 'hp'
}

function renderMenu(lists: readonly CallDeviceList[]): jest.Mock {
  const onPick = jest.fn()
  renderWithTheme(
    <MenuList>
      <CallDeviceMenu lists={lists} onPick={onPick} />
    </MenuList>
  )
  return onPick
}

describe('CallDeviceMenu', () => {
  test('the microphones and the outputs, the one in use checked', () => {
    renderMenu([MICROPHONES, OUTPUTS])

    const checked = (name: string): string | null =>
      screen.getByRole('menuitemradio', { name }).getAttribute('aria-checked')
    expect(checked('USB mic')).toBe('true')
    expect(checked('Mac mic')).toBe('false')
    expect(checked('Headphones')).toBe('true')
    expect(screen.getByText('call.microphone')).toBeTruthy()
    expect(screen.getByText('call.speaker')).toBeTruthy()
  })

  test('a click picks the device of its kind', () => {
    const onPick = renderMenu([MICROPHONES, OUTPUTS])

    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Headphones' }))

    expect(onPick).toHaveBeenCalledWith('audiooutput', 'hp')
  })

  test('a device without a name is told by its kind and rank', () => {
    renderMenu([
      {
        kind: 'audioinput',
        devices: [
          { id: 'a', label: '' },
          { id: 'b', label: '' }
        ],
        activeId: 'a'
      }
    ])

    expect(
      screen.getByRole('menuitemradio', { name: 'call.microphone 2' })
    ).toBeTruthy()
  })

  test('no camera: says so', () => {
    renderMenu([{ kind: 'videoinput', devices: [], activeId: null }])

    expect(screen.getByText('call.noDevice')).toBeTruthy()
  })

  test('a browser that cannot choose its output: no section for it', () => {
    renderMenu([
      MICROPHONES,
      { kind: 'audiooutput', devices: [], activeId: null }
    ])

    expect(screen.queryByText('call.speaker')).toBeNull()
    expect(screen.queryByText('call.noDevice')).toBeNull()
  })
})

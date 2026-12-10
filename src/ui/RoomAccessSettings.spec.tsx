/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomAccessSettings } from './RoomAccessSettings'

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const render = (
  props: Partial<Parameters<typeof RoomAccessSettings>[0]> = {}
): { onJoinRule: jest.Mock; onListed: jest.Mock } => {
  const onJoinRule = jest.fn()
  const onListed = jest.fn()
  renderWithTheme(
    <RoomAccessSettings
      access={{ joinRule: 'invite', isListed: false }}
      joinRule="invite"
      isListed={false}
      isEncrypted={false}
      hasPublicPage={false}
      onJoinRule={onJoinRule}
      onListed={onListed}
      {...props}
    />
  )
  return { onJoinRule, onListed }
}

describe('RoomAccessSettings (D516)', () => {
  it('offers the three rules and the directory', () => {
    const { onJoinRule, onListed } = render()

    fireEvent.click(screen.getByTestId('edit-room-access-knock'))
    fireEvent.click(screen.getByTestId('edit-room-listed'))

    expect(onJoinRule).toHaveBeenCalledWith('knock')
    expect(onListed).toHaveBeenCalledWith(true)
  })

  it('offers neither Public nor the directory in an encrypted room', () => {
    render({ isEncrypted: true })

    expect(screen.queryByTestId('edit-room-access-public')).toBeNull()
    expect(screen.queryByTestId('edit-room-listed')).toBeNull()
    expect(screen.getByText('info.access.encrypted')).toBeTruthy()
  })

  it('lets an encrypted room that is listed be taken out', () => {
    render({
      isEncrypted: true,
      access: { joinRule: 'public', isListed: true },
      joinRule: 'public',
      isListed: true
    })

    expect(screen.getByTestId('edit-room-access-public')).toBeTruthy()
    expect(screen.getByTestId('edit-room-listed')).toBeTruthy()
  })

  it('keeps the room public while its web page is on, the directory apart', () => {
    render({
      access: { joinRule: 'public', isListed: true },
      joinRule: 'public',
      isListed: true,
      hasPublicPage: true
    })

    expect(
      screen.getByTestId<HTMLInputElement>('edit-room-access-invite').disabled
    ).toBe(true)
    expect(
      screen.getByTestId<HTMLInputElement>('edit-room-listed').disabled
    ).toBe(false)
  })

  it('shows a room with its web page on but out of the directory as not listed, and lets it be listed', () => {
    const { onListed } = render({
      access: { joinRule: 'public', isListed: false },
      joinRule: 'public',
      isListed: false,
      hasPublicPage: true
    })

    const listed = screen.getByTestId<HTMLInputElement>('edit-room-listed')
    expect(listed.checked).toBe(false)
    fireEvent.click(listed)
    expect(onListed).toHaveBeenCalledWith(true)
  })

  it('tells a restricted room and offers no rule', () => {
    render({
      access: { joinRule: 'other', isListed: false },
      joinRule: 'other'
    })

    expect(screen.getByText('info.access.other')).toBeTruthy()
    expect(screen.queryByTestId('edit-room-access-invite')).toBeNull()
    expect(screen.getByTestId('edit-room-listed')).toBeTruthy()
  })
})

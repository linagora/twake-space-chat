import { useRef, type ReactElement } from 'react'

import { Camera, Icon } from '@linagora/twake-icons'
import { Box } from '@linagora/twake-mui'

import { IconAction } from '../IconAction/IconAction'

const SIZE = 96

export function PicturePicker({
  label,
  preview,
  onPick,
  'data-testid': testId
}: {
  label: string
  preview: string | null
  onPick: (file: File) => void
  'data-testid'?: string
}): ReactElement {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        data-testid={testId ? `${testId}-input` : undefined}
        onChange={event => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) onPick(file)
        }}
      />
      <IconAction
        label={label}
        data-testid={testId}
        sx={{
          width: SIZE,
          height: SIZE,
          p: 0,
          '&&': { borderRadius: '50%' },
          overflow: 'hidden',
          backgroundColor: 'action.selected',
          color: 'text.secondary'
        }}
        onClick={() => input.current?.click()}
      >
        {preview ? (
          <Box
            component="img"
            src={preview}
            alt=""
            sx={{ width: SIZE, height: SIZE, objectFit: 'cover' }}
          />
        ) : (
          <Icon icon={Camera} size={32} />
        )}
      </IconAction>
    </>
  )
}

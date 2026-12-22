import { useRef, type ReactElement } from 'react'

import { Button, Typography } from '@linagora/twake-mui'

import { Stack } from '@/ds/Stack/Stack'

import { useI18n } from '../useI18n'

/**
 * The one image of a new post: an « Add image » button that opens the file
 * picker, then the name of the picked file and a button to take it off.
 *
 * Used by: NewPostDialog.
 */
export function ImageField({
  image,
  onChange
}: {
  image: File | null
  onChange: (image: File | null) => void
}): ReactElement {
  const { t } = useI18n()
  const picker = useRef<HTMLInputElement>(null)
  return (
    <Stack direction="row" gap={1} align="center">
      <input
        ref={picker}
        type="file"
        accept="image/*"
        hidden
        data-testid="forum-form-image"
        onChange={event => {
          const [file] = event.target.files ?? []
          // « image/* » only filters the picker; a dropped or forced file may not be one
          if (file?.type.startsWith('image/')) onChange(file)
          event.target.value = ''
        }}
      />
      {image ? (
        <>
          <Typography variant="body2" noWrap>
            {image.name}
          </Typography>
          <Button
            size="small"
            data-testid="forum-form-remove-image"
            onClick={() => {
              onChange(null)
            }}
          >
            {t('forum.form.removeImage')}
          </Button>
        </>
      ) : (
        <Button
          size="small"
          data-testid="forum-form-add-image"
          onClick={() => {
            picker.current?.click()
          }}
        >
          {t('forum.form.addImage')}
        </Button>
      )}
    </Stack>
  )
}

import { type ReactElement, type RefObject } from 'react'

import { Globe, Icon, Key } from '@linagora/twake-icons'
import { TextField } from '@linagora/twake-mui'

import { MAX_NAME_LENGTH } from '@/domain/text'
import { PicturePicker } from '@/ds/PicturePicker/PicturePicker'
import { Stack } from '@/ds/Stack/Stack'
import { ToggleRow } from '@/ds/ToggleRow/ToggleRow'

import { lengthHint } from '../lengthHint'
import { useI18n } from '../useI18n'

/** The picture and the name of a new room; the name says when it is missing. */
export function NameFields({
  isGroup,
  name,
  isNameMissing,
  nameInput,
  preview,
  onName,
  onPicture
}: {
  isGroup: boolean
  name: string
  isNameMissing: boolean
  nameInput: RefObject<HTMLInputElement | null>
  preview: string | null
  onName: (name: string) => void
  onPicture: (picture: File | null) => void
}): ReactElement {
  const { t } = useI18n()
  return (
    <>
      <Stack align="center">
        <PicturePicker
          label={t('settings.avatar')}
          preview={preview}
          data-testid="create-avatar"
          onPick={onPicture}
        />
      </Stack>
      <TextField
        label={t(isGroup ? 'create.groupName' : 'create.name')}
        value={name}
        required
        error={isNameMissing}
        helperText={
          isNameMissing
            ? t('create.nameRequired')
            : lengthHint(name, MAX_NAME_LENGTH)
        }
        inputRef={nameInput}
        slotProps={{
          htmlInput: {
            maxLength: MAX_NAME_LENGTH,
            'data-testid': 'create-name'
          }
        }}
        onChange={event => {
          onName(event.target.value)
        }}
      />
    </>
  )
}

/**
 * « Encrypted » (a group or a forum) and « Public »: one turns the other off,
 * a public room being in the clear.
 */
export function AccessToggles({
  isGroup,
  isEncryptable,
  isPublic,
  isEncrypted,
  onPublic,
  onEncrypted
}: {
  isGroup: boolean
  isEncryptable: boolean
  isPublic: boolean
  isEncrypted: boolean
  onPublic: (isPublic: boolean) => void
  onEncrypted: (isEncrypted: boolean) => void
}): ReactElement {
  const { t } = useI18n()
  return (
    <>
      {isEncryptable ? (
        <ToggleRow
          label={t('create.encrypted')}
          help={t('info.encryptedHelp')}
          icon={<Icon icon={Key} size={20} />}
          checked={isEncrypted}
          disabled={isPublic}
          data-testid="create-encrypted"
          onChange={onEncrypted}
        />
      ) : null}
      <ToggleRow
        label={t(isGroup ? 'create.publicGroup' : 'create.publicShort')}
        help={t(isGroup ? 'create.publicGroupHelp' : 'create.public')}
        icon={<Icon icon={Globe} size={20} />}
        checked={isPublic}
        disabled={isEncrypted}
        data-testid="create-public"
        onChange={onPublic}
      />
    </>
  )
}

/** The topic of a new room. */
export function TopicField({
  topic,
  onTopic
}: {
  topic: string
  onTopic: (topic: string) => void
}): ReactElement {
  const { t } = useI18n()
  return (
    <TextField
      label={t('create.topic')}
      value={topic}
      data-testid="create-topic"
      multiline
      onChange={event => {
        onTopic(event.target.value)
      }}
    />
  )
}

import { type ReactElement } from 'react'

import { Globe, Hand, Icon, Lock } from '@linagora/twake-icons'
import {
  Checkbox,
  FormControlLabel,
  ListItemIcon,
  MenuItem,
  TextField
} from '@linagora/twake-mui'

import { type PageAccess } from '@/domain/roomManagement'

import { useI18n } from '../useI18n'

const PAGE_ACCESSES: readonly PageAccess[] = ['open', 'invite', 'approval']

const ACCESS_ICONS = {
  open: Globe,
  invite: Lock,
  approval: Hand
} as const satisfies Record<PageAccess, unknown>

/**
 * A Broadcast (D90): who follows it, its address (an open one only) and
 * whether followers react. The space select goes between the two, so this
 * renders its part before it (`AccessFields`) and after it (`ReactionsField`).
 * Used by: CreateRoomView, for the `page` kind.
 */
export function AccessFields({
  access,
  slug,
  onAccess,
  onSlug
}: {
  access: PageAccess
  slug: string
  onAccess: (access: PageAccess) => void
  onSlug: (slug: string) => void
}): ReactElement {
  const { t } = useI18n()
  return (
    <>
      <TextField
        select
        label={t('create.page.access')}
        value={access}
        slotProps={{
          htmlInput: { 'data-testid': 'create-page-access' },
          select: {
            SelectDisplayProps: {
              'data-testid': 'create-page-access-select'
            } as object
          }
        }}
        onChange={event => {
          onAccess(event.target.value as PageAccess)
        }}
      >
        {PAGE_ACCESSES.map(each => (
          <MenuItem key={each} value={each} data-testid={`page-access-${each}`}>
            <ListItemIcon>
              <Icon icon={ACCESS_ICONS[each]} />
            </ListItemIcon>
            {t(`create.page.${each}`)}
          </MenuItem>
        ))}
      </TextField>
      {access === 'open' ? (
        <TextField
          label={t('create.page.address')}
          value={slug}
          required
          helperText={t('create.page.addressHelp')}
          slotProps={{
            htmlInput: { 'data-testid': 'create-page-address' }
          }}
          onChange={event => {
            onSlug(event.target.value.toLowerCase())
          }}
        />
      ) : null}
    </>
  )
}

/** Whether followers of a Broadcast may react to its messages. */
export function ReactionsField({
  checked,
  onChange
}: {
  checked: boolean
  onChange: (checked: boolean) => void
}): ReactElement {
  const { t } = useI18n()
  return (
    <FormControlLabel
      control={
        <Checkbox
          checked={checked}
          slotProps={{
            input: { 'data-testid': 'create-page-reactions' } as object
          }}
          onChange={event => {
            onChange(event.target.checked)
          }}
        />
      }
      label={t('create.page.reactions')}
    />
  )
}

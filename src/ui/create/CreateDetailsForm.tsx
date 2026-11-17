import { Fragment, type ReactElement } from 'react'

import { Alert } from '@linagora/twake-mui'

import { FormColumn } from '@/ds/FormColumn/FormColumn'
import { PillButton } from '@/ds/PillButton/PillButton'
import { Stack } from '@/ds/Stack/Stack'

import { type CreateKind } from '../createPath'
import { useI18n } from '../useI18n'
import { DirectPerson } from './DirectPerson'
import { type SpaceChoice } from './ParentSelect'
import { RoomFormFields } from './RoomFormFields'
import { type CreateForm } from './useCreateForm'
import { type CreateSubmit } from './useCreateSubmit'

/**
 * The form of a new conversation: the person of a direct chat, or the fields
 * of a room, the error of the last try, and « Create » with « Cancel » at the
 * foot. « Cancel » is the back arrow of the header: one step back, or out.
 * Used by: CreateRoomView.
 */
export function CreateDetailsForm({
  kind,
  form,
  submit,
  spaces,
  onBack
}: {
  kind: CreateKind
  form: CreateForm
  submit: CreateSubmit
  spaces: readonly SpaceChoice[]
  onBack: () => void
}): ReactElement {
  const { t } = useI18n()
  // The fields in a column of 680 px; the people of a direct message are a
  // list, the whole width (D361)
  const Column = kind === 'direct' ? Fragment : FormColumn
  return (
    <Stack
      grow
      component="form"
      noValidate
      onSubmit={event => {
        event.preventDefault()
        submit.submit()
      }}
    >
      <Stack grow scroll>
        <Column>
          <Stack gap={2} padding={2}>
            {kind === 'direct' ? (
              <DirectPerson person={form.person} onPick={form.setPerson} />
            ) : (
              <RoomFormFields
                kind={kind}
                form={form}
                spaces={spaces}
                isNameMissing={submit.isNameMissing}
                nameInput={submit.nameInput}
                onAccess={submit.clearProblem}
              />
            )}
            {submit.problem ? (
              <Alert severity="error" role="alert">
                {submit.problem}
              </Alert>
            ) : null}
          </Stack>
        </Column>
      </Stack>
      <FormColumn>
        <PillButton
          type="submit"
          loading={submit.isPending}
          disabled={kind === 'direct' && form.person === null}
          data-testid="create-submit"
          cancel={{
            children: t('common.cancel'),
            'data-testid': 'create-cancel-button',
            onClick: onBack
          }}
        >
          {t('create.submit')}
        </PillButton>
      </FormColumn>
    </Stack>
  )
}

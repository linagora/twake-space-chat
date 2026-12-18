import { type ReactElement } from 'react'
import { useLocation, useParams } from 'react-router'

import { Icon, Previous } from '@linagora/twake-icons'

import { isEmbedded } from '@/app/embedSignIn'
import { ChatShell } from '@/ds/ChatShell/ChatShell'
import { IconAction } from '@/ds/IconAction/IconAction'
import { MainColumn } from '@/ds/MainColumn/MainColumn'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { Stack } from '@/ds/Stack/Stack'

import { FramedShell } from './AppFrame'
import { CreateGroupPeople } from './CreateGroupPeople'
import { RoomList } from './RoomList'
import { SecurityBanner } from './SecurityBanner'
import { CreateDetailsForm } from './create/CreateDetailsForm'
import { useCreateForm } from './create/useCreateForm'
import { useCreateNavigation } from './create/useCreateNavigation'
import { useCreateSubmit } from './create/useCreateSubmit'
import { useWritableSpaces } from './create/useWritableSpaces'
import { asCreateKind, type CreateKind } from './createPath'
import { useI18n, type Translate } from './useI18n'

function titleKey(kind: CreateKind, step: 'people' | 'details'): string {
  if (kind !== 'group') return `create.new.${kind}`
  return step === 'people' ? 'create.addPeople' : 'create.groupTitle'
}

function headerTitle(
  t: Translate,
  kind: CreateKind,
  step: 'people' | 'details',
  spaceName: string | undefined
): string {
  if (kind === 'group' && spaceName) {
    return t('create.groupIn', { name: spaceName })
  }
  return t(titleKey(kind, step))
}

export function CreateRoomView({
  kind,
  parentId = null
}: {
  kind: CreateKind
  parentId?: string | null
}): ReactElement {
  const { t } = useI18n()
  const { goBack, openRoom } = useCreateNavigation()
  const spaces = useWritableSpaces()
  const form = useCreateForm(kind, parentId)
  const submit = useCreateSubmit(kind, form, openRoom)
  const { step, hasPeopleStep, setStep } = form
  const isPeopleStep = kind === 'group' && step === 'people'
  const onBack =
    hasPeopleStep && step === 'details'
      ? () => {
          setStep('people')
        }
      : goBack
  const back = (onClick: () => void): ReactElement => (
    <IconAction
      label={t('common.cancel')}
      data-testid="create-cancel"
      onClick={onClick}
    >
      <Icon icon={Previous} />
    </IconAction>
  )
  return (
    <Stack grow data-testid="create-room-view">
      {isPeopleStep ? (
        <CreateGroupPeople
          back={back(goBack)}
          picked={form.picked}
          onChange={form.setPicked}
          onCancel={goBack}
          onNext={() => {
            setStep('details')
          }}
        />
      ) : (
        <>
          <PaneHeader
            level={1}
            focusKey={`${kind}-${step}`}
            title={headerTitle(
              t,
              kind,
              step,
              spaces.find(({ room }) => room.id === form.values.parent)?.room
                .name
            )}
            navigation={back(onBack)}
          />
          <CreateDetailsForm
            kind={kind}
            form={form}
            submit={submit}
            spaces={spaces}
            onBack={onBack}
          />
        </>
      )}
    </Stack>
  )
}

export function CreateRoomScreen({
  labels,
  kind: fixedKind,
  parentId
}: {
  labels: { start: string; main: string; end: string }
  kind?: string
  parentId?: string
}): ReactElement {
  const { kind = fixedKind ?? 'group' } = useParams()
  const isInEmbed = isEmbedded(useLocation().pathname)
  const shown = asCreateKind(kind)
  const view = (
    <CreateRoomView key={shown} kind={shown} parentId={parentId ?? null} />
  )
  return isInEmbed ? (
    <ChatShell labels={labels} narrowPane="main" main={view} />
  ) : (
    <FramedShell
      labels={labels}
      narrowPane="main"
      banner={<SecurityBanner />}
      start={<RoomList />}
      main={<MainColumn>{view}</MainColumn>}
    />
  )
}

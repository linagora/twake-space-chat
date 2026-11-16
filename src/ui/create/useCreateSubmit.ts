import { useMutation } from '@tanstack/react-query'
import { useRef, useState, type RefObject } from 'react'

import { type ChatApp } from '@/app/createChatApp'

import { useChatApp } from '../chatAppContext'
import { type CreateKind } from '../createPath'
import { describeError } from '../describeError'
import { showToast } from '../toasts'
import { useI18n } from '../useI18n'
import { buildNewRoom, createErrorKey } from './roomForm'
import { type CreateForm } from './useCreateForm'

/** What the form shows of its submit: pending, the error, the name missing. */
export interface CreateSubmit {
  submit: () => void
  isPending: boolean
  problem: string | null
  clearProblem: () => void
  isNameMissing: boolean
  nameInput: RefObject<HTMLInputElement | null>
}

type Translate = ReturnType<typeof useI18n>['t']

/** The picture read before the room exists: a failure here makes no half-made room. */
interface Upload {
  name: string
  mimeType: string
  data: Uint8Array
}

async function readPicture(picture: File | null): Promise<Upload | null> {
  return picture
    ? {
        name: picture.name,
        mimeType: picture.type,
        data: new Uint8Array(await picture.arrayBuffer())
      }
    : null
}

/**
 * The picture and the people follow the new room, which opens at once; a
 * failure is said after the page closed: an error toast, until closed.
 */
function finishInBackground(
  app: ChatApp,
  roomId: string,
  form: CreateForm,
  upload: Upload | null,
  t: Translate
): void {
  const { name } = form.values
  const tell = (key: 'create.pictureFailed' | 'create.peopleFailed'): void => {
    showToast({ message: t(key, { name }), isError: true })
  }
  void app.rooms
    .finishNewRoom(
      roomId,
      {
        userIds: [...form.picked.keys()],
        ...(upload ? { picture: upload } : {})
      },
      'pointer'
    )
    .then(({ isPictureFailed, failedPeople }) => {
      if (isPictureFailed) tell('create.pictureFailed')
      else if (failedPeople > 0) tell('create.peopleFailed')
      return undefined
    })
    .catch(() => {
      tell('create.peopleFailed')
    })
}

/**
 * The submit of the Create form: makes the room (or opens the direct chat),
 * tells why it failed, and leaves for the new room. A direct conversation
 * starts on « Create », not on picking the person.
 * Used by: CreateRoomView.
 */
export function useCreateSubmit(
  kind: CreateKind,
  form: CreateForm,
  openRoom: (roomId: string) => void
): CreateSubmit {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [problem, setProblem] = useState<string | null>(null)
  // Said under the name, never in the bubble of the browser (noValidate)
  const [isNameMissing, setIsNameMissing] = useState(false)
  const nameInput = useRef<HTMLInputElement>(null)
  const describe = (error: string): string => {
    const key = createErrorKey(error)
    return key
      ? t(key)
      : t('create.failed', { reason: describeError(t, error) })
  }
  const create = useMutation({
    mutationFn: async () => {
      if (kind === 'direct') {
        const { person } = form
        return person
          ? app.rooms.startDirectChat(person.userId, 'pointer')
          : null
      }
      const upload = await readPicture(form.picture)
      const result = await app.rooms.createRoom(
        buildNewRoom(kind, form.values),
        'pointer'
      )
      if (result.ok) finishInBackground(app, result.roomId, form, upload, t)
      return result
    },
    onMutate: () => {
      setProblem(null)
      setIsNameMissing(false)
    },
    onSuccess: result => {
      if (!result) return
      if (result.ok) openRoom(result.roomId)
      else if (result.error === 'empty_name') {
        setIsNameMissing(true)
        nameInput.current?.focus()
      } else setProblem(describe(result.error))
    },
    onError: () => {
      setProblem(describe('unknown'))
    }
  })
  return {
    submit: () => {
      create.mutate()
    },
    isPending: create.isPending,
    problem,
    clearProblem: () => {
      setProblem(null)
    },
    isNameMissing,
    nameInput
  }
}

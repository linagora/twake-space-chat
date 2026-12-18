import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useId, useState, type ReactElement } from 'react'

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  TextField
} from '@linagora/twake-mui'

import { MAX_TITLE_LENGTH } from '@/application/useCases/forum'
import { inferMimeType, type AttachmentUpload } from '@/domain/attachment'
import { type ForumKind } from '@/domain/forum'
import { ProfileChoices } from '@/ds/ProfileCard/ProfileCard'

import { ClosableDialogTitle } from '../ClosableDialogTitle'
import { useChatApp } from '../chatAppContext'
import { lengthHint } from '../lengthHint'
import { readImageInfo } from '../mediaInfo'
import { showToast } from '../toasts'
import { useI18n } from '../useI18n'
import { ImageField } from './ImageField'
import { TagsField } from './TagsField'
import { forumKeys } from './queries'

const focusOnMount = (input: HTMLInputElement | null): void => {
  input?.focus()
}

async function upload(file: File): Promise<AttachmentUpload> {
  return {
    name: file.name,
    mimeType: inferMimeType(file.name, file.type),
    data: new Uint8Array(await file.arrayBuffer()),
    ...(await readImageInfo(file))
  }
}

const KINDS: readonly ForumKind[] = ['bug', 'idea']

export function NewPostDialog({
  roomId,
  initialTitle,
  onClose
}: {
  roomId: string
  initialTitle: string
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const titleId = useId()
  const [title, setTitle] = useState(initialTitle)
  const [kind, setKind] = useState<ForumKind>('idea')
  const [text, setText] = useState('')
  const [image, setImage] = useState<File | null>(null)
  const [tags, setTags] = useState<string[]>([])
  const send = useMutation({
    mutationFn: async () => {
      const result = await app.forum.createPost(
        roomId,
        {
          title,
          kind,
          text,
          tags,
          ...(image && { image: await upload(image) })
        },
        'pointer'
      )
      if (!result.ok) throw new Error(result.error)
    },
    onError: () => {
      showToast({ message: t('forum.postFailed'), isError: true })
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: forumKeys.posts(accountKey, roomId)
      })
      onClose()
    }
  })
  const isTooLong = title.trim().length > MAX_TITLE_LENGTH
  return (
    <Dialog
      open
      size="small"
      aria-labelledby={titleId}
      data-testid="forum-form"
      onClose={onClose}
    >
      <ClosableDialogTitle id={titleId} onClose={onClose}>
        {t('forum.newPost')}
      </ClosableDialogTitle>
      <DialogContent>
        <TextField
          fullWidth
          margin="normal"
          label={t('forum.form.title')}
          value={title}
          error={isTooLong}
          helperText={lengthHint(title, MAX_TITLE_LENGTH)}
          inputRef={focusOnMount}
          slotProps={{ htmlInput: { 'data-testid': 'forum-form-title' } }}
          onChange={event => {
            setTitle(event.target.value)
          }}
        />
        <ProfileChoices
          label={t('forum.form.kind')}
          value={kind}
          choices={KINDS.map(each => ({
            value: each,
            label: t(`forum.kind.${each}`),
            testId: `forum-form-kind-${each}`
          }))}
          onChange={next => {
            setKind(next === 'bug' ? 'bug' : 'idea')
          }}
        />
        <TextField
          fullWidth
          multiline
          minRows={3}
          margin="normal"
          label={t('forum.form.text')}
          value={text}
          slotProps={{ htmlInput: { 'data-testid': 'forum-form-text' } }}
          onChange={event => {
            setText(event.target.value)
          }}
        />
        <TagsField tags={tags} onChange={setTags} />
        <ImageField image={image} onChange={setImage} />
      </DialogContent>
      <DialogActions>
        <Button data-testid="forum-form-cancel" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button
          variant="contained"
          data-testid="forum-form-submit"
          disabled={send.isPending || title.trim() === '' || isTooLong}
          onClick={() => {
            send.mutate()
          }}
        >
          {t('forum.form.submit')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

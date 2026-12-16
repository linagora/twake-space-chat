import { type ReactElement, type RefObject } from 'react'

import { AccessFields, ReactionsField } from './BroadcastFields'
import { type SpaceChoice } from './ParentSelect'
import { ParentSelect } from './ParentSelect'
import { AccessToggles, NameFields, TopicField } from './RoomFields'
import { type CreateForm } from './useCreateForm'

/**
 * The fields of a new room that is not a direct chat: picture, name, who may
 * join (not for a Broadcast, which has its own access), topic, the space,
 * and for a Broadcast its access, address and reactions.
 * Used by: CreateDetailsForm.
 */
export function RoomFormFields({
  kind,
  form,
  spaces,
  isNameMissing,
  nameInput,
  onAccess
}: {
  kind: string
  form: CreateForm
  spaces: readonly SpaceChoice[]
  isNameMissing: boolean
  nameInput: RefObject<HTMLInputElement | null>
  /** The error of the last try may be about the address, a field this choice removes. */
  onAccess: () => void
}): ReactElement {
  const { values, patch } = form
  const isGroup = kind === 'group'
  const isPage = kind === 'page'
  const isForum = kind === 'forum'
  const parentSelect = (
    <ParentSelect
      value={values.parent}
      spaces={spaces}
      onChange={parent => {
        patch({ parent })
      }}
    />
  )
  return (
    <>
      <NameFields
        isGroup={isGroup}
        name={values.name}
        isNameMissing={isNameMissing}
        nameInput={nameInput}
        preview={form.preview}
        onName={name => {
          patch({ name })
        }}
        onPicture={form.setPicture}
      />
      {isPage ? null : (
        <AccessToggles
          isGroup={isGroup}
          isEncryptable={isGroup || isForum}
          isPublic={values.isPublic}
          isEncrypted={values.isEncrypted}
          onPublic={isPublic => {
            patch({ isPublic })
          }}
          onEncrypted={isEncrypted => {
            patch({ isEncrypted })
          }}
        />
      )}
      <TopicField
        topic={values.topic}
        onTopic={topic => {
          patch({ topic })
        }}
      />
      {isPage ? (
        <>
          <AccessFields
            access={values.access}
            slug={values.slug}
            onAccess={access => {
              patch({ access })
              onAccess()
            }}
            onSlug={typedSlug => {
              patch({ typedSlug })
            }}
          />
          {parentSelect}
          <ReactionsField
            checked={values.allowsReactions}
            onChange={allowsReactions => {
              patch({ allowsReactions })
            }}
          />
        </>
      ) : (
        parentSelect
      )}
    </>
  )
}

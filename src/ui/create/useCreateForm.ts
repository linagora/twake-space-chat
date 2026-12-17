import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'

import { suggestSlug } from '@/domain/roomManagement'

import { type PickedPeople } from '../CreateGroupPeople'
import { type CreateKind } from '../createPath'
import { type PickedPerson } from './DirectPerson'
import { NO_PARENT, startsWithPeople, type CreateValues } from './roomForm'

interface Fields extends Omit<CreateValues, 'slug'> {
  typedSlug: string | null
}

function usePicturePreview(picture: File | null): string | null {
  const [preview, setPreview] = useState<string | null>(null)
  useEffect(() => {
    if (!picture) {
      setPreview(null)
      return undefined
    }
    const url = URL.createObjectURL(picture)
    setPreview(url)
    return () => {
      URL.revokeObjectURL(url)
    }
  }, [picture])
  return preview
}

export interface CreateForm {
  values: CreateValues
  patch: (next: Partial<Fields>) => void
  person: PickedPerson | null
  setPerson: (person: PickedPerson | null) => void
  picked: PickedPeople
  setPicked: (picked: PickedPeople) => void
  hasPeopleStep: boolean
  step: 'people' | 'details'
  setStep: (step: 'people' | 'details') => void
  picture: File | null
  setPicture: (picture: File | null) => void
  preview: string | null
}

export function useCreateForm(
  kind: CreateKind,
  parentId: string | null
): CreateForm {
  const [searchParams] = useSearchParams()
  const [fields, setFields] = useState<Fields>(() => ({
    name: searchParams.get('name') ?? '',
    topic: '',
    isPublic: false,
    isEncrypted: false,
    parent: searchParams.get('parent') ?? parentId ?? NO_PARENT,
    access: 'open',
    typedSlug: null,
    allowsReactions: true
  }))
  const patch = (next: Partial<Fields>): void => {
    setFields(current => ({ ...current, ...next }))
  }
  const [person, setPerson] = useState<PickedPerson | null>(null)
  const [picked, setPicked] = useState<PickedPeople>(new Map())
  const [hasPeopleStep] = useState(() =>
    startsWithPeople(kind, {
      parent: searchParams.get('parent'),
      name: searchParams.get('name'),
      parentId
    })
  )
  const [step, setStep] = useState<'people' | 'details'>(
    hasPeopleStep ? 'people' : 'details'
  )
  const [picture, setPicture] = useState<File | null>(null)
  const values: CreateValues = {
    ...fields,
    slug: fields.typedSlug ?? suggestSlug(fields.name)
  }
  return {
    values,
    patch,
    person,
    setPerson,
    picked,
    setPicked,
    hasPeopleStep,
    step,
    setStep,
    picture,
    setPicture,
    preview: usePicturePreview(picture)
  }
}

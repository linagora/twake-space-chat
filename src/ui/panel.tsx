import {
  Fragment,
  lazy,
  Suspense,
  type ComponentProps,
  type ComponentType,
  type ReactElement,
  type ReactNode,
  useState
} from 'react'

import { requestVersionCheck } from '@linagora/twake-react-new-version'

import { PanelLoadFailed } from './PanelLoadFailed'

export function onLoadFailed(error: unknown): void {
  reportError(error)
  requestVersionCheck()
}

export function orLoadFailed<P extends object>(
  load: () => Promise<{ default: ComponentType<P> }>,
  Frame: ComponentType<{ children?: ReactNode }> = Fragment
): () => Promise<{ default: ComponentType<P> }> {
  return () =>
    load().catch((error: unknown) => {
      onLoadFailed(error)
      return {
        default: (({ onClose }: { onClose?: () => void }) => (
          <Frame>
            <PanelLoadFailed onClose={onClose} />
          </Frame>
        )) as ComponentType<P>
      }
    })
}

export type Loader<P extends object> = () => Promise<{
  default: ComponentType<P>
}>

const loadedComponents = new WeakMap<object, ComponentType<never>>()

export function remember<P extends object>(load: Loader<P>): Loader<P> {
  return () =>
    load().then(module => {
      loadedComponents.set(load, module.default as ComponentType<never>)
      return module
    })
}

export function panel<P extends object>(
  load: Loader<P>,
  Frame: ComponentType<{ children?: ReactNode }> = Fragment
): (props: P) => ReactElement {
  const Lazy = lazy(orLoadFailed(remember(load), Frame))
  return function Panel(props: P): ReactElement {
    const [Loaded] = useState(
      () => loadedComponents.get(load) as ComponentType<P> | undefined
    )
    return (
      <Suspense fallback={<Frame />}>
        {Loaded ? (
          <Loaded {...props} />
        ) : (
          <Lazy {...(props as ComponentProps<typeof Lazy>)} />
        )}
      </Suspense>
    )
  }
}

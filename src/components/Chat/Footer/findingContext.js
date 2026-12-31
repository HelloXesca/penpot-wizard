import { createContext } from 'react'
import { useStore } from '@nanostores/react'
import { $beautyPage } from '@/stores/beautyLintStore'
import { $dsHome } from '@/stores/dsHomeStore'

/** Takes what Show could not do, where the list's notice is not drawn (the design system report). */
export const ShowNotice = createContext(undefined)

/** The open page. Before the first page change only the read of the design system home knows it. */
export function useOpenPageId() {
  const changed = useStore($beautyPage).pageId
  const read = useStore($dsHome).openPageId
  return changed ?? read
}

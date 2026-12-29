import { useStore } from '@nanostores/react'
import { $beautyFile, $beautyLint, $beautyPage } from '@/stores/beautyLintStore'
import { $guardrailsV2 } from '@/stores/settingsStore'
import { $chatReviews, $reviewWatch } from '@/stores/aiReviewStore'
import { aiBox } from '@/utils/aiReviewView'

/** SRS-24 FR-11.6: the reviews of this chat with open findings on the current page, for the row and its list. */
export function useAiBox() {
  const chat = useStore($chatReviews)
  const watch = useStore($reviewWatch)
  const file = useStore($beautyFile)
  const v2 = useStore($guardrailsV2)
  const page = useStore($beautyPage)
  const lint = useStore($beautyLint)
  return aiBox(chat.map((c) => c.record), { watch, file, v2, pageId: page.pageId ?? lint.result?.scope.pageId ?? null })
}

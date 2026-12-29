/**
 * SRS-24 FR-11.4, FR-12: an item of the list that is ignored or restored goes away, with the button that had the focus.
 * Call before the change; the returned function moves the focus to the next item, else the one before, else the top of
 * the list, when the item is gone.
 */
export function focusAfterRemoval(el) {
  const next = el?.nextElementSibling?.querySelector('button')
  const prev = el?.previousElementSibling?.querySelector('button')
  const dialog = el?.closest('[role="dialog"]')
  return () => requestAnimationFrame(() => {
    if (el?.isConnected && el.contains(document.activeElement)) return
    const to = [next, prev].find((b) => b?.isConnected) ?? dialog?.querySelector('button, input')
    to?.focus()
  })
}

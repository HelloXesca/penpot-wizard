/**
 * SRS-24 FR-11.4, FR-12: an item of the list that is ignored or restored goes away, with the button that had the focus.
 * Call before the change; the returned function moves the focus to the next item, else the one before, else the top of
 * the list, when the item is gone. The item itself takes it, never one of its buttons: a second Enter must not change
 * anything else. `heading` (SRS-26 FR-4.8, after a fix): the next item, else the section's heading; and an item that
 * stays does not keep the focus on its fix button. In the Diagnosis panel the heading button of the Reuse section comes
 * before the top of the dialog.
 */
export function focusAfterRemoval(el, { heading = false } = {}) {
  const item = (node) => (node?.matches?.('li') ? node : null)
  const group = el?.parentElement?.closest('li')
  const next = item(el?.nextElementSibling)
  const prev = heading ? group ?? el?.closest('ul')?.previousElementSibling : item(el?.previousElementSibling) ?? group
  const dialog = el?.closest('[role="dialog"]')
  const sectionHeading = el?.closest('section')?.querySelector('h3 button')
  return () => requestAnimationFrame(() => {
    const kept = el?.isConnected && el.contains(document.activeElement)
    if (kept && !(heading && document.activeElement.dataset.fix !== undefined)) return
    const to = kept ? el : [next, prev, sectionHeading].find((n) => n?.isConnected) ?? dialog?.querySelector('button, input')
    if (to?.matches('li')) to.tabIndex = -1
    to?.focus()
  })
}

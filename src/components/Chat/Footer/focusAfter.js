/**
 * SRS-24 FR-11.4, FR-12: an item of the list that is ignored or restored goes away, with the button that had the focus.
 * Call before the change; the returned function moves the focus to the next item, else the one before, else the top of
 * the list, when the item is gone. `heading` (SRS-26 FR-4.8, after a fix): the next item, else the section's heading.
 * In the Diagnosis panel the heading button of the Reuse section comes before the top of the dialog.
 */
export function focusAfterRemoval(el, { heading = false } = {}) {
  const next = el?.nextElementSibling?.querySelector('button')
  const prev = heading ? el?.closest('ul')?.previousElementSibling : el?.previousElementSibling?.querySelector('button')
  const dialog = el?.closest('[role="dialog"]')
  const sectionHeading = el?.closest('section')?.querySelector('h3 button')
  return () => requestAnimationFrame(() => {
    if (el?.isConnected && el.contains(document.activeElement)) return
    const to = [next, prev, sectionHeading].find((b) => b?.isConnected) ?? dialog?.querySelector('button, input')
    to?.focus()
  })
}

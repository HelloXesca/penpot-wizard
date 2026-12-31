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
  const keysOf = (node) => node?.dataset?.keys?.split(' ') ?? []
  const group = el?.parentElement?.closest('li')
  const next = item(el?.nextElementSibling)
  const prev = heading ? null : item(el?.previousElementSibling)
  const above = heading && !group ? el?.closest('ul')?.previousElementSibling : null
  const dialog = el?.closest('[role="dialog"]')
  const section = el?.closest('section')
  const sectionHeading = section?.querySelector('h3 button')
  const root = dialog ?? section
  // an item may be drawn anew meanwhile, as the place left of a group of two is: it is found again by its keys
  const later = (node, keys = keysOf(node)) => () => (node?.isConnected ? node
    : [...(root?.querySelectorAll('li[data-keys]') ?? [])].find((li) => keysOf(li).some((k) => keys.includes(k))))
  const own = keysOf(el)
  const rest = group ? later(null, keysOf(group).filter((k) => !own.includes(k))) : null
  const order = [later(next), prev && later(prev), rest, () => group, () => above, () => sectionHeading]
  return () => requestAnimationFrame(() => {
    const active = document.activeElement
    // after a fix the focus can be lost with the preview that held it: an item that stays takes it
    const kept = el?.isConnected && (el.contains(active) || (heading && active === document.body))
    if (kept && !(heading && (active === document.body || active.dataset.fix !== undefined))) return
    let to = kept ? el : null
    for (let i = 0; !to?.isConnected && i < order.length; i += 1) to = order[i]?.()
    // a report names its own place: the first button of the panel is a view tab
    if (!to?.isConnected) to = dialog?.querySelector('[data-focus-home]') ?? dialog?.querySelector('button, input')
    if (to?.matches('li')) to.tabIndex = -1
    to?.focus()
  })
}

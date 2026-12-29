import { describe, it, expect, beforeEach } from 'vitest'
import {
  $storageNotice, noteRemoved, noteNotSaved, noteNotStarted, dismissStorageNotice, STORAGE_NOTICE,
} from '@/stores/storageNoticeStore'

beforeEach(dismissStorageNotice)

describe('SRS-33 AC-8 the storage notice', () => {
  it('SRS-33 AC-8: keeps every removal in order and every flag until dismissed', () => {
    noteRemoved(['A'])
    noteNotSaved()
    noteRemoved(['B'])
    noteNotStarted()
    expect($storageNotice.get()).toEqual({ removed: ['A', 'B'], notSaved: true, notStarted: true })
    dismissStorageNotice()
    expect($storageNotice.get()).toEqual({ removed: [], notSaved: false, notStarted: false })
  })

  it('SRS-33 AC-8: the texts for one, three and nine removed conversations', () => {
    expect(STORAGE_NOTICE.removed(['Landing page']))
      .toBe('An old conversation was removed because storage is full: "Landing page". This cannot be undone.')
    expect(STORAGE_NOTICE.removed(['A', 'B', 'C']))
      .toBe('3 old conversations were removed because storage is full: "A", "B" and "C". This cannot be undone.')
    expect(STORAGE_NOTICE.removed(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I']))
      .toBe('9 old conversations were removed because storage is full: "A", "B", "C", "D", "E" and 4 more. This cannot be undone.')
  })

  it('SRS-33 AC-8: a long title is clipped to 60 characters', () => {
    expect(STORAGE_NOTICE.removed(['x'.repeat(61)])).toContain(`"${'x'.repeat(60)}…"`)
    expect(STORAGE_NOTICE.removed(['x'.repeat(60)])).toContain(`"${'x'.repeat(60)}"`)
  })

  it('SRS-33 AC-8: the fixed texts, with no em dash in any', () => {
    expect(STORAGE_NOTICE.title).toBe('Storage is full')
    expect(STORAGE_NOTICE.notSaved).toBe('Your latest messages could not be saved, so they will be missing when you open this conversation again. Delete conversations you no longer need to make room for new messages.')
    expect(STORAGE_NOTICE.notStarted).toBe('A new conversation could not be started. Delete conversations you no longer need, then try again.')
    expect(STORAGE_NOTICE.button).toBe('Got it')
    for (const text of [STORAGE_NOTICE.title, STORAGE_NOTICE.notSaved, STORAGE_NOTICE.notStarted, STORAGE_NOTICE.button, STORAGE_NOTICE.removed(['A', 'B'])]) {
      expect(text).not.toContain('\u2014')
    }
  })
})

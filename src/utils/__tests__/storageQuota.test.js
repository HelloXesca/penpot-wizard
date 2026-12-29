import { describe, it, expect } from 'vitest'
import { isQuotaError } from '@/utils/storageQuota'

describe('SRS-33 AC-7 quota error recognition', () => {
  it('SRS-33 AC-7: knows the full storage error in every form, and nothing else', () => {
    for (const e of [
      { name: 'QuotaExceededError' }, { name: 'NS_ERROR_DOM_QUOTA_REACHED' }, { code: 22 }, { code: 1014 },
      new DOMException('full', 'QuotaExceededError'),
    ]) expect(isQuotaError(e)).toBe(true)
    for (const e of [new TypeError('x'), null, undefined, { code: 18 }]) expect(isQuotaError(e)).toBe(false)
  })
})

// PYA VULN-011: icon names cannot steer the download to another file.
import { describe, it, expect } from 'vitest'
import { ICON_NAME_RE } from '@/assets/tools/iconsTool'

describe('PYA VULN-011: icon name check', () => {
  it('accepts the names the icon lists use', () => {
    for (const n of ['bxl-500px', 'fork_&_knife', 'files:folders/clipboard', 'brands/X', 'business/VIP_1']) {
      expect(ICON_NAME_RE.test(n)).toBe(true)
    }
  })
  it('refuses path and query tricks', () => {
    for (const n of ['../../attacker/repo/main/evil', 'a/b/c', 'x?y=1', 'x#y', 'a%2F..', 'a.svg', '', 'a/']) {
      expect(ICON_NAME_RE.test(n)).toBe(false)
    }
  })
})

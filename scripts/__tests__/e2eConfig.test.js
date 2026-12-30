// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { e2ePort, e2eOrigin } from '../e2eConfig.js'

describe('E2E preview port', () => {
  it('SRS-3 L3 E2E: defaults to 5176', () => {
    expect(e2ePort({})).toBe(5176)
    expect(e2ePort({ PW_E2E_PORT: '' })).toBe(5176)
  })

  it('SRS-3 L3 E2E: PW_E2E_PORT overrides it, and the origin follows', () => {
    expect(e2ePort({ PW_E2E_PORT: '6001' })).toBe(6001)
    expect(e2eOrigin({})).toBe('http://localhost:5176')
    expect(e2eOrigin({ PW_E2E_PORT: '6001' })).toBe('http://localhost:6001')
  })

  it('SRS-3 L3 E2E: refuses bad values, naming the variable', () => {
    for (const bad of ['abc', '1023', '65536', '80.5', '-1', '5e3']) {
      expect(() => e2ePort({ PW_E2E_PORT: bad }), bad).toThrow('PW_E2E_PORT')
    }
  })

  it('SRS-3 L3 E2E: refuses port 5175', () => {
    expect(() => e2ePort({ PW_E2E_PORT: '5175' })).toThrow('5175')
  })
})

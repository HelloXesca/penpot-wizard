// PYA VULN-010: the UI accepts plugin messages only from its parent window.
import { describe, it, expect, afterEach } from 'vitest'
import { isFromPluginHost } from '../messageSource'

const realParent = Object.getOwnPropertyDescriptor(window, 'parent')
afterEach(() => { if (realParent) Object.defineProperty(window, 'parent', realParent) })

describe('PYA VULN-010: message sender check', () => {
  it('in a frame, accepts only the parent window', () => {
    const parent = {}
    Object.defineProperty(window, 'parent', { value: parent, configurable: true })
    expect(isFromPluginHost({ source: parent })).toBe(true)
    expect(isFromPluginHost({ source: {} })).toBe(false)
    expect(isFromPluginHost({ source: null })).toBe(false)
  })

  it('outside a frame, accepts messages its own window dispatches', () => {
    expect(isFromPluginHost({ source: null })).toBe(true)
    expect(isFromPluginHost({ source: window })).toBe(true)
    expect(isFromPluginHost({ source: {} })).toBe(false)
  })
})

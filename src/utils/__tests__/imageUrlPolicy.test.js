// PYA VULN-005: which image URLs Penpot may fetch without asking.
import { describe, it, expect } from 'vitest'
import { imageUrlDecision, isKnownImageHost, lastUserText } from '../imageUrlPolicy'

describe('PYA VULN-005: image URL policy', () => {
  it('allows known image hosts over https', () => {
    expect(imageUrlDecision('https://images.unsplash.com/photo-1?w=800', '')).toBe('allow')
    expect(imageUrlDecision('https://upload.wikimedia.org/a.png', '')).toBe('allow')
  })

  it('asks for other hosts, lookalikes and plain http on known hosts', () => {
    expect(imageUrlDecision('https://attacker.example/i.png?d=secret', '')).toBe('ask')
    expect(imageUrlDecision('https://images.unsplash.com.attacker.example/a.png', '')).toBe('ask')
    expect(imageUrlDecision('https://user:pw@images.unsplash.com/a.png', '')).toBe('ask')
    expect(isKnownImageHost('http://images.unsplash.com/a.png')).toBe(false)
  })

  it('allows a URL the user typed, exactly', () => {
    const url = 'https://my-cdn.example/hero.png'
    expect(imageUrlDecision(url, `Use ${url} as the hero`)).toBe('allow')
    expect(imageUrlDecision(`${url}?d=x`, `Use ${url} as the hero`)).toBe('ask')
  })

  it('refuses anything that is not http or https', () => {
    expect(imageUrlDecision('file:///etc/passwd', '')).toBe('refuse')
    expect(imageUrlDecision('javascript:alert(1)', '')).toBe('refuse')
    expect(imageUrlDecision('not a url', '')).toBe('refuse')
  })

  it('reads the latest visible user message', () => {
    const msgs = [{ role: 'user', content: 'first' }, { role: 'assistant', content: 'x' }, { role: 'user', content: 'second' }, { role: 'user', hidden: true, content: 'hidden' }]
    expect(lastUserText(msgs)).toBe('second')
    expect(lastUserText([])).toBe('')
  })
})

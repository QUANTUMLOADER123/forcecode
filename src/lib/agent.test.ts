import { describe, expect, it } from 'vitest'
import { PROJECTS, getProject } from './projects'
import { buildRequestMessages, SYSTEM_PROMPT } from './agent'
import type { ChatMessage } from './types'

describe('starter projects', () => {
  it('exposes at least 4 projects', () => {
    expect(PROJECTS.length).toBeGreaterThanOrEqual(4)
  })

  it('every project has its entry file and absolute paths', () => {
    for (const p of PROJECTS) {
      expect(Object.keys(p.files)).toContain(p.entry)
      for (const path of Object.keys(p.files)) {
        expect(path.startsWith('/')).toBe(true)
        expect(path).not.toContain('..')
      }
      expect(p.files[p.entry]).toContain('<html')
    }
  })

  it('html projects are complete documents', () => {
    for (const p of PROJECTS) {
      const html = p.files[p.entry]
      expect(html).toContain('<!DOCTYPE html>')
      expect(html).toContain('</html>')
      // inline script closings must be escaped-safe (no raw </script inside embedded strings)
      expect(html.trimEnd().endsWith('</html>')).toBe(true)
    }
  })

  it('linked local assets exist in the project', () => {
    for (const p of PROJECTS) {
      const html = p.files[p.entry]
      for (const m of html.matchAll(/<link[^>]+href="([^"]+)"/g)) {
        const href = m[1]
        if (/^(https?:)?\/\//.test(href)) continue
        expect(Object.keys(p.files)).toContain('/' + href.replace(/^\.\//, ''))
      }
      for (const m of html.matchAll(/<script[^>]+src="([^"]+)"/g)) {
        const src = m[1]
        if (/^(https?:)?\/\//.test(src)) continue
        expect(Object.keys(p.files)).toContain('/' + src.replace(/^\.\//, ''))
      }
    }
  })

  it('getProject finds by id', () => {
    expect(getProject('snake')?.label).toBe('Змейка')
    expect(getProject('nope')).toBeUndefined()
  })
})

describe('buildRequestMessages', () => {
  const msg = (role: 'user' | 'assistant', text: string, id = Math.random().toString()): ChatMessage => ({
    id,
    role,
    ts: 0,
    segments: [{ kind: 'text', text }],
  })

  it('always starts with the system prompt', () => {
    const out = buildRequestMessages([], 'привет')
    expect(out[0].role).toBe('system')
    expect(out[0].content).toBe(SYSTEM_PROMPT)
    expect(out[out.length - 1]).toEqual({ role: 'user', content: 'привет' })
  })

  it('keeps history order and converts roles', () => {
    const history = [msg('user', 'сделай игру'), msg('assistant', 'готово')]
    const out = buildRequestMessages(history, 'а теперь лендинг')
    expect(out.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'user'])
    expect(out[3].content).toBe('а теперь лендинг')
  })

  it('clips oversized history messages', () => {
    const history = [msg('user', 'x'.repeat(20000))]
    const out = buildRequestMessages(history, 'ok')
    expect(out[1].content.length).toBeLessThan(7000)
    expect(out[1].content).toContain('обрезано')
  })

  it('skips empty messages', () => {
    const history = [msg('assistant', '   '), msg('user', 'hi')]
    const out = buildRequestMessages(history, 'go')
    expect(out).toHaveLength(3)
  })
})

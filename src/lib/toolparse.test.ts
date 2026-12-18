import { describe, expect, it } from 'vitest'
import { ToolStreamParser, extractJson, parseToolPayload, stripToolLines } from './toolparse'

describe('extractJson', () => {
  it('finds a balanced object', () => {
    expect(extractJson('TOOL: {"name":"a","args":{}}')).toBe('{"name":"a","args":{}}')
  })

  it('ignores braces inside strings', () => {
    const s = '{"name":"a","args":{"content":"curly { } braces"}}'
    expect(extractJson(s)).toBe(s)
  })

  it('returns null when unbalanced', () => {
    expect(extractJson('{"name":"a"')).toBeNull()
  })

  it('handles escaped quotes', () => {
    const s = '{"name":"a","args":{"content":"say \\"hi\\" {ok}"}}'
    expect(extractJson(s)).toBe(s)
  })
})

describe('parseToolPayload', () => {
  it('parses name + args', () => {
    const t = parseToolPayload('{"name":"write_file","args":{"path":"/a.txt","content":"x"}}')
    expect(t).toEqual({ name: 'write_file', args: { path: '/a.txt', content: 'x' } })
  })

  it('flattens shorthand args', () => {
    const t = parseToolPayload('{"name":"read_file","path":"/a.txt"}')
    expect(t).toEqual({ name: 'read_file', args: { path: '/a.txt' } })
  })

  it('accepts "arguments" as JSON string (openai style)', () => {
    const t = parseToolPayload('{"name":"run_js","arguments":"{\\"code\\":\\"1+1\\"}"}')
    expect(t?.name).toBe('run_js')
    expect(t?.args).toEqual({ code: '1+1' })
  })

  it('returns null for non-tool json', () => {
    expect(parseToolPayload('{"foo":1}')).toBeNull()
    expect(parseToolPayload('not json')).toBeNull()
  })
})

describe('ToolStreamParser', () => {
  it('parses a single-line tool call split across chunks', () => {
    const p = new ToolStreamParser()
    const line = 'TOOL: {"name":"write_file","args":{"path":"/a.txt","content":"hello"}}\n'
    const mid = Math.floor(line.length / 2)
    const r1 = p.push(line.slice(0, mid))
    const r2 = p.push(line.slice(mid))
    const tools = [...r1.tools, ...r2.tools]
    expect(tools).toHaveLength(1)
    expect(tools[0].name).toBe('write_file')
    expect(tools[0].args.content).toBe('hello')
    expect(r1.texts.join('')).toBe('')
    expect(r2.texts.join('')).toBe('')
  })

  it('streams commentary text before and after tools', () => {
    const p = new ToolStreamParser()
    const r1 = p.push('Сейчас напишу файл.\n')
    expect(r1.texts.join('')).toContain('Сейчас напишу')
    const r2 = p.push('TOOL: {"name":"list_files","args":{}}\nГотово!\n')
    expect(r2.tools).toHaveLength(1)
    expect(r2.texts.join('')).toContain('Готово!')
  })

  it('accumulates multi-line JSON until it parses', () => {
    const p = new ToolStreamParser()
    const r1 = p.push('TOOL: {"name":"write_file","args":{"path":"/a.txt",\n')
    expect(r1.tools).toHaveLength(0)
    const r2 = p.push('"content":"line1\\nline2"}}\n')
    expect(r2.tools).toHaveLength(1)
    expect(r2.tools[0].args.content).toBe('line1\nline2')
  })

  it('supports ```tool fences', () => {
    const p = new ToolStreamParser()
    const r = p.push('```tool\n{"name":"read_file","args":{"path":"/x"}}\n```\n')
    expect(r.tools).toHaveLength(1)
    expect(r.tools[0].name).toBe('read_file')
  })

  it('supports bullet-prefixed TOOL lines', () => {
    const p = new ToolStreamParser()
    const r = p.push('- TOOL: {"name":"open_preview","args":{"path":"/index.html"}}\n')
    expect(r.tools).toHaveLength(1)
    expect(r.tools[0].name).toBe('open_preview')
  })

  it('flushes remaining text on end()', () => {
    const p = new ToolStreamParser()
    p.push('partial line without newline')
    const r = p.end()
    expect(r.texts.join('')).toContain('partial line')
  })

  it('falls back to text when accumulated tool JSON never parses', () => {
    const p = new ToolStreamParser()
    p.push('TOOL: {"name":"broken",\n')
    p.push('{"also": "broken"\n')
    const r = p.end()
    expect(r.tools).toHaveLength(0)
    expect(r.texts.join('')).toContain('broken')
  })

  it('handles a big realistic agent turn', () => {
    const p = new ToolStreamParser()
    const turn =
      'Отлично, создаю проект:\n\n' +
      'TOOL: {"name":"write_file","args":{"path":"/index.html","content":"<html>\\n<body>hi</body>\\n</html>"}}\n' +
      'Файл готов. Теперь стили:\n' +
      'TOOL: {"name":"write_file","args":{"path":"/style.css","content":"body{color:red}"}}\n' +
      'Проверяю:\n' +
      'TOOL: {"name":"run_js","args":{"code":"console.log(1+1)"}}\n' +
      'Всё работает!'
    let allText = ''
    const tools: string[] = []
    for (let i = 0; i < turn.length; i += 17) {
      const r = p.push(turn.slice(i, i + 17))
      allText += r.texts.join('\n')
      tools.push(...r.tools.map((t) => t.name))
    }
    const fin = p.end()
    allText += fin.texts.join('\n')
    tools.push(...fin.tools.map((t) => t.name))
    expect(tools).toEqual(['write_file', 'write_file', 'run_js'])
    expect(allText).toContain('Отлично')
    expect(allText).toContain('Всё работает')
    expect(allText).not.toContain('TOOL:')
  })
})

describe('stripToolLines', () => {
  it('removes tool lines only', () => {
    const text = 'commentary\nTOOL: {"name":"x","args":{}}\nmore'
    expect(stripToolLines(text)).toBe('commentary\nmore')
  })
})

// Full agent-loop integration tests with a scripted "model" over mocked fetch.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { runAgentTurn, type AgentEvent, type AgentIO } from './agent'
import { createVFS, listFiles, readFile, writeFile } from './fs'
import { DEFAULT_SETTINGS, type VFS } from './types'

const enc = new TextEncoder()

function sse(events: string[]): Response {
  let i = 0
  const stream = new ReadableStream<Uint8Array>({
    pull(c) {
      if (i < events.length) c.enqueue(enc.encode(events[i++]))
      else c.close()
    },
  })
  return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } })
}

function delta(content: string): string {
  return `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`
}

function makeIO(vfs: VFS, events: AgentEvent[], overrides: Partial<AgentIO> = {}): AgentIO {
  return {
    settings: { ...DEFAULT_SETTINGS, autoDemo: false },
    signal: new AbortController().signal,
    onEvent: (e) => events.push(e),
    readFile: (p) => readFile(vfs, p),
    writeFile: (p, c) => {
      const next = writeFile(vfs, p, c)
      for (const k of Object.keys(next)) vfs[k] = next[k]
      for (const k of Object.keys(vfs)) if (!(k in next)) delete vfs[k]
    },
    deleteFile: (p) => {
      if (!(p in vfs)) return false
      delete vfs[p]
      return true
    },
    listFilesText: () => listFiles(vfs).join('\n'),
    openFile: () => {},
    openPreview: () => {},
    addImage: () => {},
    ...overrides,
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('runAgentTurn', () => {
  it('executes tool calls from the stream and returns a final answer', async () => {
    // turn 1: commentary + write_file + run_js; turn 2: final answer
    let call = 0
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(() => {
        call++
        if (call === 1) {
          return Promise.resolve(
            sse([
              delta('Создаю файл:\n'),
              delta('TOOL: {"name":"write_file","args":{"path":"/hello.txt","content":"привет мир"}}\n'),
              delta('Проверяю:\n'),
              delta('TOOL: {"name":"list_files","args":{}}\n'),
              'data: [DONE]\n\n',
            ]),
          )
        }
        return Promise.resolve(sse([delta('Готово, файл создан и проверен.'), 'data: [DONE]\n\n']))
      }),
    )

    const vfs = createVFS()
    const events: AgentEvent[] = []
    const io = makeIO(vfs, events)

    const result = await runAgentTurn('сделай файл', [], io)

    expect(readFile(vfs, '/hello.txt')).toBe('привет мир')
    expect(result.text).toContain('Готово')
    expect(result.tools.map((t) => t.call.name)).toEqual(['write_file', 'list_files'])

    const starts = events.filter((e) => e.type === 'tool_start')
    const ends = events.filter((e) => e.type === 'tool_end')
    expect(starts).toHaveLength(2)
    expect(ends).toHaveLength(2)
    expect(events.some((e) => e.type === 'provider' && e.id === 'pollinations')).toBe(true)
    expect(events.at(-1)?.type).toBe('done')

    // second request must contain the tool result wrapper
    const fetchMock = vi.mocked(fetch)
    const secondBody = JSON.parse(String(fetchMock.mock.calls[1][1]?.body)) as {
      messages: Array<{ role: string; content: string }>
    }
    const lastMsg = secondBody.messages.at(-1)
    expect(lastMsg?.role).toBe('user')
    expect(lastMsg?.content).toContain('<tool_result name="write_file" status="ok">')
  })

  it('handles multi-turn tool chains (up to final answer)', async () => {
    let call = 0
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(() => {
        call++
        if (call <= 2) {
          return Promise.resolve(
            sse([delta(`TOOL: {"name":"write_file","args":{"path":"/step${call}.txt","content":"${call}"}}\n`), 'data: [DONE]\n\n']),
          )
        }
        return Promise.resolve(sse([delta('Все шаги выполнены.'), 'data: [DONE]\n\n']))
      }),
    )

    const vfs = createVFS()
    const events: AgentEvent[] = []
    const result = await runAgentTurn('пошагово', [], makeIO(vfs, events))

    expect(readFile(vfs, '/step1.txt')).toBe('1')
    expect(readFile(vfs, '/step2.txt')).toBe('2')
    expect(result.text).toContain('Все шаги')
    expect(call).toBe(3)
  })

  it('falls back to the offline demo when all providers fail', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new TypeError('Failed to fetch')),
    )

    const vfs = createVFS()
    const events: AgentEvent[] = []
    const io: AgentIO = makeIO(vfs, events, {
      settings: { ...DEFAULT_SETTINGS, autoDemo: true },
    })

    const result = await runAgentTurn('привет', [], io)

    expect(events.some((e) => e.type === 'provider' && e.id === 'demo')).toBe(true)
    expect(result.text).toContain('Forcecode')
    expect(result.text.length).toBeGreaterThan(100)
  }, 15_000)

  it('demo scenario builds a calculator project end-to-end', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new TypeError('Failed to fetch')),
    )

    const vfs = createVFS()
    const events: AgentEvent[] = []
    const opened: string[] = []
    const previews: string[] = []
    const io: AgentIO = makeIO(vfs, events, {
      settings: { ...DEFAULT_SETTINGS, autoDemo: true },
      openFile: (p) => opened.push(p),
      openPreview: (p) => previews.push(p),
    })

    const result = await runAgentTurn('сделай калькулятор', [], io)

    expect(readFile(vfs, '/index.html')).toContain('<html')
    expect(readFile(vfs, '/style.css')).toBeTruthy()
    expect(readFile(vfs, '/app.js')).toContain('addEventListener')
    expect(previews).toContain('/index.html')
    expect(result.tools.some((t) => t.call.name === 'open_preview')).toBe(true)
    expect(result.text).toContain('Готово')
  }, 20_000)

  it('reports unknown tools as errors without crashing', async () => {
    let call = 0
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(() => {
        call++
        if (call === 1) {
          return Promise.resolve(
            sse([delta('TOOL: {"name":"frobnicate","args":{}}\n'), 'data: [DONE]\n\n']),
          )
        }
        return Promise.resolve(sse([delta('Исправился.'), 'data: [DONE]\n\n']))
      }),
    )

    const vfs = createVFS()
    const events: AgentEvent[] = []
    const result = await runAgentTurn('boom', [], makeIO(vfs, events))

    const ends = events.filter((e) => e.type === 'tool_end')
    expect(ends).toHaveLength(1)
    expect(ends[0]).toMatchObject({ status: 'error' })
    expect(result.text).toContain('Исправился')
  })

  it('aborts cleanly mid-stream', async () => {
    const ctrl = new AbortController()
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(() => {
        const stream = new ReadableStream<Uint8Array>({
          async pull(c) {
            c.enqueue(enc.encode(delta('chunk')))
            await new Promise((r) => setTimeout(r, 30))
          },
        })
        return Promise.resolve(new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } }))
      }),
    )

    const events: AgentEvent[] = []
    const io: AgentIO = { ...makeIO(createVFS(), events), signal: ctrl.signal }
    setTimeout(() => ctrl.abort(), 60)

    await expect(runAgentTurn('stop please', [], io)).rejects.toThrow()
  })
})

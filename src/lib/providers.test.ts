import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  AllProvidersFailedError,
  PROVIDERS,
  streamWithFailover,
  type ChatMsg,
} from './providers'
import { DEFAULT_SETTINGS } from './types'

const enc = new TextEncoder()

function sseBody(events: string[]): ReadableStream<Uint8Array> {
  let i = 0
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (i < events.length) controller.enqueue(enc.encode(events[i++]))
      else controller.close()
    },
  })
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function sseResponse(events: string[]): Response {
  return new Response(sseBody(events), {
    status: 200,
    headers: { 'content-type': 'text/event-stream' },
  })
}

function delta(content: string): string {
  return `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`
}

const MSGS: ChatMsg[] = [
  { role: 'system', content: 'sys' },
  { role: 'user', content: 'hi' },
]

function args(settings = { ...DEFAULT_SETTINGS }) {
  return {
    messages: MSGS,
    model: 'openai',
    temperature: 0.5,
    settings,
    signal: new AbortController().signal,
  }
}

async function collect(gen: AsyncGenerator<string>): Promise<string> {
  let out = ''
  for await (const chunk of gen) out += chunk
  return out
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('streamWithFailover', () => {
  it('streams SSE deltas from the first provider', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      sseResponse([delta('Привет'), delta(' мир'), 'data: [DONE]\n\n']),
    )
    vi.stubGlobal('fetch', fetchMock)

    const providers: string[] = []
    const text = await collect(
      streamWithFailover({
        ...args(),
        onProvider: (_id, label) => providers.push(label),
      }),
    )
    expect(text).toBe('Привет мир')
    expect(providers).toEqual([PROVIDERS[0].label])
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe(PROVIDERS[0].url)
  })

  it('fails over to the next provider when the first is down', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      // both the POST and the GET fallback of pollinations fail…
      if (String(url).includes('text.pollinations.ai')) {
        return Promise.reject(new TypeError('Failed to fetch'))
      }
      // …but the next provider works
      return Promise.resolve(sseResponse([delta('ok from fallback'), 'data: [DONE]\n\n']))
    })
    vi.stubGlobal('fetch', fetchMock)

    const status: Record<string, string> = {}
    const providers: string[] = []
    const text = await collect(
      streamWithFailover({
        ...args(),
        onStatus: (id, st) => (status[id] = st.state),
        onProvider: (_id, label) => providers.push(label),
      }),
    )
    expect(text).toBe('ok from fallback')
    expect(status.pollinations).toBe('fail')
    expect(status.hackclub).toBe('ok')
    expect(providers).toEqual([PROVIDERS[1].label])
    // pollinations POST + pollinations GET fallback + hackclub
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('strips the model field and retries on HTTP 400', async () => {
    let call = 0
    const bodies: Record<string, unknown>[] = []
    const fetchMock = vi.fn().mockImplementation((_url: string, init: RequestInit) => {
      call++
      const body = JSON.parse(String(init.body)) as Record<string, unknown>
      bodies.push(body)
      if (call === 1) return Promise.resolve(jsonResponse({ error: 'bad model' }, 400))
      return Promise.resolve(sseResponse([delta('recovered'), 'data: [DONE]\n\n']))
    })
    vi.stubGlobal('fetch', fetchMock)

    const text = await collect(streamWithFailover(args()))
    expect(text).toBe('recovered')
    expect(bodies[0]).toHaveProperty('model')
    expect(bodies[1]).not.toHaveProperty('model')
  })

  it('handles plain JSON (non-streaming) responses', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ choices: [{ message: { content: 'полный ответ' } }] }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const text = await collect(streamWithFailover(args()))
    expect(text).toBe('полный ответ')
  })

  it('handles plain text responses', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('обычный текст', { status: 200, headers: { 'content-type': 'text/plain' } }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const text = await collect(streamWithFailover(args()))
    expect(text).toBe('обычный текст')
  })

  it('throws AllProvidersFailedError when everything is down', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    vi.stubGlobal('fetch', fetchMock)
    await expect(collect(streamWithFailover(args()))).rejects.toBeInstanceOf(AllProvidersFailedError)
    expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(PROVIDERS.length)
  })

  it('respects disabled providers', async () => {
    const settings = { ...DEFAULT_SETTINGS, enabledProviders: { pollinations: false, hackclub: false, airforce: false } }
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await expect(collect(streamWithFailover(args(settings)))).rejects.toBeInstanceOf(AllProvidersFailedError)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('stops on abort', async () => {
    const ctrl = new AbortController()
    ctrl.abort()
    const fetchMock = vi.fn().mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          const err = new Error('Aborted')
          err.name = 'AbortError'
          reject(err)
        }),
    )
    vi.stubGlobal('fetch', fetchMock)
    await expect(collect(streamWithFailover({ ...args(), signal: ctrl.signal }))).rejects.toThrow()
  })
})

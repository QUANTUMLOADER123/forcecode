// Free, keyless LLM providers with automatic failover + streaming.
//
// Primary:   Pollinations.ai   (OpenAI-compatible, anonymous tier)
// Fallbacks: Hack Club AI, AirForce — also free & keyless.
// Everything degrades gracefully: any network/CORS/HTTP error moves to the
// next provider; the agent layer falls back to the offline demo last.

import type { ModelOption, ProviderId, ProviderStatus, Settings } from './types'

export interface ChatMsg {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export type { ProviderId }

export interface ProviderDef {
  id: Exclude<ProviderId, 'demo'>
  label: string
  url: string
  sendModel: boolean
  /** Fixed model id for providers whose catalog differs from Pollinations'. */
  defaultModel?: string
  referrer?: boolean
  /** pollinations accepts an optional JWT for higher rate limits */
  token?: boolean
}

export const PROVIDERS: ProviderDef[] = [
  {
    id: 'pollinations',
    label: 'Pollinations.ai',
    url: 'https://text.pollinations.ai/openai',
    sendModel: true,
    referrer: true,
    token: true,
  },
  {
    id: 'hackclub',
    label: 'Hack Club AI',
    url: 'https://ai.hackclub.com/chat/completions',
    sendModel: true,
    defaultModel: 'qwen/qwen3-32b',
  },
  {
    id: 'airforce',
    label: 'AirForce',
    url: 'https://api.airforce/v1/chat/completions',
    sendModel: true,
    defaultModel: 'gpt-4o-mini',
  },
]

export const FALLBACK_MODELS: ModelOption[] = [
  { id: 'gpt-oss-20b', label: 'gpt-oss-20b', description: 'Анонимная бесплатная модель (по умолчанию)', fast: true },
  { id: 'openai', label: 'openai', description: 'Сбалансированная универсальная модель', fast: false },
  { id: 'openai-fast', label: 'openai-fast', description: 'Быстрые ответы, лёгкие задачи', fast: true },
  { id: 'openai-large', label: 'openai-large', description: 'Максимум качества для сложного кода', fast: false },
  { id: 'mistral', label: 'mistral', description: 'Mistral — компактная и быстрая', fast: true },
  { id: 'qwen-coder', label: 'qwen-coder', description: 'Специализация на генерации кода', fast: false },
  { id: 'deepseek-reasoning', label: 'deepseek-reasoning', description: 'Рассуждение перед ответом', fast: false },
]

export class ProviderError extends Error {
  constructor(
    public providerId: ProviderId,
    public providerLabel: string,
    message: string,
    public status?: number,
  ) {
    super(message)
    this.name = 'ProviderError'
  }
}

export class AllProvidersFailedError extends Error {
  constructor(public last?: ProviderError) {
    super('Все бесплатные ИИ-сервисы недоступны')
    this.name = 'AllProvidersFailedError'
  }
}

export function isAbortError(err: unknown): boolean {
  return (
    err instanceof DOMException && err.name === 'AbortError'
  ) || (err instanceof Error && err.name === 'AbortError')
}

function friendlyHttp(status: number): string {
  if (status === 401 || status === 403) return `HTTP ${status}: доступ запрещён`
  if (status === 402) return `HTTP ${status}: лимит бесплатного тарифа`
  if (status === 413) return `HTTP ${status}: промпт слишком длинный`
  if (status === 429) return `HTTP ${status}: слишком много запросов, ждём`
  if (status >= 500) return `HTTP ${status}: сервер недоступен`
  return `HTTP ${status}`
}

/** Parse Retry-After header into seconds (cap absurd values). Returns null if absent/invalid. */
function retryAfterSeconds(res: Response): number | null {
  const raw = res.headers.get('retry-after')
  if (!raw) return null
  const asNum = Number(raw)
  if (Number.isFinite(asNum) && asNum >= 0) return Math.min(asNum, 3600)
  const asDate = Date.parse(raw)
  if (!Number.isNaN(asDate)) return Math.max(0, Math.min((asDate - Date.now()) / 1000, 3600))
  return null
}

const sleepWithSignal = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'))
      return
    }
    const t = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(t)
      reject(new DOMException('Aborted', 'AbortError'))
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })

/** Extract assistant text from any OpenAI-ish response shape. */
function extractContent(json: unknown): string {
  if (json == null) return ''
  if (typeof json === 'string') return json
  const obj = json as Record<string, unknown>
  const choices = obj.choices
  if (Array.isArray(choices) && choices[0]) {
    const ch = choices[0] as Record<string, unknown>
    const msg = (ch.message ?? ch.delta) as Record<string, unknown> | undefined
    if (msg) {
      if (typeof msg.content === 'string') return msg.content
      if (Array.isArray(msg.content)) {
        return msg.content
          .map((c) => {
            const part = c as Record<string, unknown>
            return typeof part.text === 'string' ? part.text : ''
          })
          .join('')
      }
    }
    if (typeof ch.text === 'string') return ch.text
  }
  for (const key of ['content', 'text', 'response', 'message', 'completion'] as const) {
    const v = obj[key]
    if (typeof v === 'string') return v
    if (v && typeof v === 'object') {
      const inner = (v as Record<string, unknown>).content
      if (typeof inner === 'string') return inner
    }
  }
  return ''
}

function deltaFromEvent(json: unknown): string {
  return extractContent(json)
}

interface StreamArgs {
  messages: ChatMsg[]
  model: string
  temperature: number
  settings: Settings
  signal: AbortSignal
  /** Called when we are waiting for a free rate-limit slot (Pollinations 402/429). */
  onWait?: (msg: string) => void
}

/** Stream one provider. Throws ProviderError on failure. */
async function* streamProvider(
  def: ProviderDef,
  args: StreamArgs,
  onConnect?: () => void,
): AsyncGenerator<string> {
  const { messages, model, temperature, settings, signal } = args

  const variants: Record<string, unknown>[] = []
  const base: Record<string, unknown> = { messages, stream: true, temperature }
  const bodyModel = def.defaultModel ?? (def.sendModel ? model : undefined)
  if (bodyModel) base.model = bodyModel
  if (def.referrer) base.referrer = 'forcecode'
  variants.push(base)
  if (base.model !== undefined) {
    const noModel = { ...base }
    delete noModel.model
    variants.push(noModel)
    const minimal = { messages, stream: true }
    variants.push(minimal)
  }

  let lastStatus = 0
  let lastMsg = ''
  variantLoop: for (let i = 0; i < variants.length; i++) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream, application/json, text/plain',
    }
    if (def.token && settings.pollinationsToken) {
      headers['Authorization'] = `Bearer ${settings.pollinationsToken.trim()}`
    }

    let res: Response | null = null
    let slotWaited = false
    for (let attempt = 0; attempt < 3; attempt++) {
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
      try {
        res = await fetch(def.url, {
          method: 'POST',
          headers,
          body: JSON.stringify(variants[i]),
          signal,
          mode: 'cors',
        })
      } catch (err) {
        if (isAbortError(err)) throw err
        lastMsg = networkMessage(err)
        lastStatus = 0
        break variantLoop // network/CORS failure won't improve with a different body
      }
      if (res.ok) break

      lastStatus = res.status
      lastMsg = friendlyHttp(res.status)

      // Pollinations free tier: one request per ~30s slot. Wait for the slot once.
      const waitable = (res.status === 402 || res.status === 429) && !slotWaited
      const waitSec = retryAfterSeconds(res)
      if (waitable && waitSec !== null && waitSec <= 45 && args.onWait) {
        slotWaited = true
        const ms = Math.round((waitSec + 1) * 1000)
        args.onWait(`${def.label}: ждём свободный слот ~${Math.ceil(waitSec)}с`)
        await sleepWithSignal(ms, signal)
        continue // retry the same body
      }

      if (res.status === 400 || res.status === 422) break // try stripped body variant
      res = null
      break
    }

    if (res && res.ok) {
      onConnect?.()
      yield* readBodyAsTextStream(res, def, args)
      return
    }
    if (lastStatus === 400 || lastStatus === 422) continue // next stripped variant
    break // fatal for this provider
  }

  // GET fallback (pollinations plain-text endpoint)
  if (def.id === 'pollinations' && !signal.aborted) {
    try {
      const text = yield* simpleGetFallback(args, def)
      onConnect?.()
      yield text
      return
    } catch (err) {
      if (isAbortError(err)) throw err
      lastMsg = lastMsg || networkMessage(err)
    }
  }

  throw new ProviderError(def.id, def.label, lastMsg || 'пустой ответ', lastStatus || undefined)
}

function networkMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err)
  if (/Failed to fetch|NetworkError|load failed/i.test(msg)) {
    return 'сеть/CORS: сервис недоступен из браузера'
  }
  return msg.slice(0, 160)
}

/** Read a response body as a text stream (SSE, JSON or plain text). */
async function* readBodyAsTextStream(
  res: Response,
  def: ProviderDef,
  args: StreamArgs,
): AsyncGenerator<string> {
  const body = res.body
  if (!body) {
    const text = await res.text()
    yield* emitWhole(text, def, args)
    return
  }

  const reader = body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buf = ''
  let mode: 'unknown' | 'sse' | 'plain' = 'unknown'
  let sseBlock = ''

  const handleSseBlock = (block: string): string[] => {
    const out: string[] = []
    for (const rawLine of block.split('\n')) {
      const line = rawLine.trim()
      if (!line.startsWith('data:')) continue
      const payload = line.slice(5).trim()
      if (!payload || payload === '[DONE]') continue
      try {
        const d = deltaFromEvent(JSON.parse(payload))
        if (d) out.push(d)
      } catch {
        /* partial json inside data line — ignore */
      }
    }
    return out
  }

  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buf += decoder.decode(value, { stream: true })
      if (mode === 'unknown') {
        const first = buf.replace(/^\s+/, '').slice(0, 16)
        if (first.startsWith('data:') || first.startsWith('event:')) mode = 'sse'
        else if (buf.length > 0 && first.length >= 16) mode = 'plain'
        else continue
      }
      if (mode === 'sse') {
        let idx: number
        while ((idx = buf.indexOf('\n\n')) !== -1) {
          sseBlock = buf.slice(0, idx)
          buf = buf.slice(idx + 2)
          for (const piece of handleSseBlock(sseBlock)) yield piece
        }
      }
    }
    buf += decoder.decode()
    if (mode === 'sse') {
      if (buf.trim()) for (const piece of handleSseBlock(buf)) yield piece
      return
    }
    // plain / json accumulation
    if (buf.trim()) yield* emitWhole(buf, def, args)
  } finally {
    try {
      reader.releaseLock()
    } catch {
      /* ignore */
    }
  }
}

function* emitWhole(text: string, def: ProviderDef, args: StreamArgs): Generator<string> {
  void def
  void args
  const trimmed = text.trim()
  if (!trimmed) return
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const content = extractContent(JSON.parse(trimmed))
      if (content) {
        yield content
        return
      }
    } catch {
      /* fall through: treat as plain text */
    }
  }
  yield text
}

/** Pollinations plain GET endpoint — last-ditch single-shot completion. */
async function* simpleGetFallback(args: StreamArgs, def: ProviderDef): AsyncGenerator<string> {
  const { messages, model, settings, signal } = args
  const sys = messages
    .filter((m) => m.role === 'system')
    .map((m) => m.content)
    .join('\n\n')
  const convo = messages
    .filter((m) => m.role !== 'system')
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
    .join('\n\n')
  const prompt = (sys ? sys + '\n\n' : '') + convo
  const url = new URL('https://text.pollinations.ai/' + encodeURIComponent(prompt))
  if (model) url.searchParams.set('model', model)
  url.searchParams.set('referrer', 'forcecode')
  const headers: Record<string, string> = {}
  if (settings.pollinationsToken) headers['Authorization'] = `Bearer ${settings.pollinationsToken.trim()}`
  const res = await fetch(url.toString(), { signal, headers, mode: 'cors' })
  if (!res.ok) throw new ProviderError('pollinations', 'Pollinations.ai', friendlyHttp(res.status), res.status)
  let got = false
  for await (const piece of readBodyAsTextStream(res, def, args)) {
    if (piece) {
      got = true
      yield piece
    }
  }
  if (!got) throw new ProviderError('pollinations', 'Pollinations.ai', 'пустой ответ')
}

export interface FailoverArgs extends StreamArgs {
  onStatus?: (id: ProviderId, status: ProviderStatus) => void
  onProvider?: (id: ProviderId, label: string) => void
}

/**
 * Try enabled providers in order until one streams successfully.
 * Yields text deltas; throws AllProvidersFailedError when every one fails.
 */
export async function* streamWithFailover(args: FailoverArgs): AsyncGenerator<string> {
  const active = PROVIDERS.filter((p) => args.settings.enabledProviders[p.id] !== false)
  if (active.length === 0) throw new AllProvidersFailedError()

  let lastErr: ProviderError | undefined
  for (const def of active) {
    if (args.signal.aborted) throw new DOMException('Aborted', 'AbortError')
    args.onStatus?.(def.id, { state: 'checking', label: def.label })
    try {
      let connected = false
      const notify = () => {
        if (!connected) {
          connected = true
          args.onProvider?.(def.id, def.label)
        }
      }
      let received = false
      for await (const chunk of streamProvider(def, args, notify)) {
        if (chunk) {
          received = true
          yield chunk
        }
      }
      if (!received) throw new ProviderError(def.id, def.label, 'пустой ответ')
      args.onStatus?.(def.id, { state: 'ok', label: def.label })
      return
    } catch (err) {
      if (isAbortError(err)) throw err
      const pe =
        err instanceof ProviderError
          ? err
          : new ProviderError(def.id, def.label, err instanceof Error ? err.message : String(err))
      lastErr = pe
      args.onStatus?.(def.id, { state: 'fail', detail: pe.message, label: def.label })
    }
  }
  throw new AllProvidersFailedError(lastErr)
}

/** Discover the live model list from Pollinations (falls back to a static list). */
export async function fetchModels(timeoutMs = 6000): Promise<ModelOption[]> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch('https://text.pollinations.ai/models', {
      signal: ctrl.signal,
      mode: 'cors',
    })
    if (!res.ok) return FALLBACK_MODELS
    const json = await res.json()
    const list: unknown[] = Array.isArray(json)
      ? json
      : json && typeof json === 'object' && Array.isArray((json as { models?: unknown[] }).models)
        ? (json as { models: unknown[] }).models
        : []
    if (list.length === 0) return FALLBACK_MODELS
    const models: ModelOption[] = []
    for (const item of list) {
      if (typeof item === 'string') {
        models.push({ id: item, label: item })
        continue
      }
      if (item && typeof item === 'object') {
        const rec = item as Record<string, unknown>
        const id = typeof rec.name === 'string' ? rec.name : typeof rec.id === 'string' ? rec.id : null
        if (!id) continue
        const description = typeof rec.description === 'string' ? rec.description : undefined
        const output = Array.isArray(rec.output_modalities) ? (rec.output_modalities as string[]) : []
        if (output.length && !output.includes('text')) continue // image/audio-only models
        models.push({
          id,
          label: id,
          description,
          fast: /fast|mini|flash/i.test(id),
        })
      }
    }
    return models.length ? models : FALLBACK_MODELS
  } catch {
    return FALLBACK_MODELS
  } finally {
    clearTimeout(timer)
  }
}

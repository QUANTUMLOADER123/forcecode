// The agent loop: streams from free providers, parses TOOL: lines,
// executes tools against the virtual workspace, feeds results back.

import { AllProvidersFailedError, isAbortError, streamWithFailover, type ChatMsg } from './providers'
import { demoStream } from './demo'
import { ToolStreamParser, type ToolCall } from './toolparse'
import { baseName, exists, listFilesText, normalizePath, parentPath, readFile, writeFile, deletePath } from './fs'
import { runJs } from './sandbox'
import type { ChatMessage, ProviderId, ProviderStatus, Settings } from './types'

export const SYSTEM_PROMPT = `You are Forcecode, an expert AI software engineer working inside an interactive IDE with a virtual filesystem and a JavaScript sandbox.

# Tool protocol
To call a tool, output EXACTLY one single-line JSON object prefixed with "TOOL: ":
TOOL: {"name":"write_file","args":{"path":"/index.html","content":"<!DOCTYPE html>..."}}
- One tool call = one single line. Escape newlines as \\n inside JSON strings.
- Never wrap TOOL lines in code fences.
- You may write short markdown commentary around TOOL lines — the user sees it streamed live.
- After your tools run you receive their results in <tool_result> messages. Keep working until the task is fully done.
- Your final message must contain NO TOOL lines: plain markdown, in the USER'S LANGUAGE (if they write Russian, answer in Russian).

# Tools
- list_files {} — all file paths in the workspace
- read_file {"path":"/app.js"} — full file content
- write_file {"path":"/app.js","content":"..."} — create or overwrite with the COMPLETE file content
- delete_file {"path":"/old.js"}
- run_js {"code":"console.log(1+1)"} — run JavaScript in a sandbox; returns console output and errors. Use it to verify your logic.
- generate_image {"prompt":"a neon cat in space","path":"/img/cat.png"} — free text-to-image (Pollinations.ai, no key); saves the image URL as a file
- open_file {"path":"/app.js"} — open a file in the editor
- open_preview {"path":"/index.html"} — open the HTML preview panel

# Rules
1. Always write complete files. NEVER placeholders, ellipsis, "..." or "omitted".
2. Read before you rewrite: prefer read_file, then write_file with the full updated content.
3. For small apps use /index.html + /style.css + /app.js.
4. After writing non-trivial JS, verify it with run_js and fix errors if reported.
5. Keep commentary short and in the user's language.
6. UI must be responsive, accessible and polished; dark theme by default.
7. Workspace paths are absolute and start with "/".
8. FREE-TIER LIMITS: replies are capped (~1500 tokens) and requests are rate-limited (~1 per 30s).
   - Emit ALL tool calls of one step in a SINGLE response (several TOOL lines), then stop.
   - Keep commentary minimal so tool calls fit in the reply.
   - generate_image: at most ONE per task (the service allows one image per ~45s).
   - If a file would be huge, still write it completely but keep the code lean.`

export type AgentEvent =
  | { type: 'provider'; id: ProviderId; label: string }
  | { type: 'status'; id: ProviderId; status: ProviderStatus }
  | { type: 'text'; text: string }
  | { type: 'tool_start'; id: string; call: ToolCall }
  | { type: 'tool_end'; id: string; name: string; status: 'ok' | 'error'; result: string; durationMs: number }
  | { type: 'error'; message: string }
  | { type: 'done' }

export interface AgentIO {
  settings: Settings
  signal: AbortSignal
  onEvent(e: AgentEvent): void
  // virtual fs
  readFile(path: string): string | null
  writeFile(path: string, content: string): void
  deleteFile(path: string): boolean
  listFilesText(): string
  // ui hooks
  openFile(path: string): void
  openPreview(path: string): void
  addImage(path: string, url: string): void
}

export function imageUrl(prompt: string, width = 1024, height = 576): string {
  const seed = Math.floor(Math.random() * 1_000_000)
  const url = new URL(`https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}`)
  url.searchParams.set('width', String(width))
  url.searchParams.set('height', String(height))
  url.searchParams.set('nologo', 'true')
  url.searchParams.set('seed', String(seed))
  url.searchParams.set('model', 'flux')
  url.searchParams.set('referrer', 'forcecode')
  return url.toString()
}

const MAX_ITERATIONS = 12

function clip(text: string, max: number): string {
  if (text.length <= max) return text
  const head = text.slice(0, Math.floor(max * 0.75))
  const tail = text.slice(-Math.floor(max * 0.2))
  return `${head}\n…[обрезано ${text.length - max} символов]…\n${tail}`
}

/**
 * Compact chat history into a provider-friendly message list.
 * Pollinations' free lane caps prompts at 16k characters counting everything,
 * so we keep the newest messages inside a total budget.
 */
export function buildRequestMessages(history: ChatMessage[], userText: string): ChatMsg[] {
  const out: ChatMsg[] = [{ role: 'system', content: SYSTEM_PROMPT }]
  let budget = 12_500 // chars for history + user message

  const userClip = Math.min(6000, budget)
  const userTextClipped = clip(userText, userClip)
  budget -= userTextClipped.length

  const recent = history.slice(-24).reverse() // newest first, trimmed back up to budget
  const picked: ChatMsg[] = []
  for (const msg of recent) {
    if (budget <= 600) break
    if (msg.role === 'system') continue
    const text = msg.segments
      .map((s) => (s.kind === 'text' ? s.text : `TOOL: ${JSON.stringify({ name: s.name, args: s.args })}`))
      .join('\n')
      .trim()
    if (!text) continue
    const clipped = clip(text, Math.min(3500, budget))
    budget -= clipped.length
    picked.push({ role: msg.role === 'user' ? 'user' : 'assistant', content: clipped })
  }
  picked.reverse()
  out.push(...picked)
  out.push({ role: 'user', content: userTextClipped })
  return out
}

interface ToolOutcome {
  call: ToolCall
  id: string
  status: 'ok' | 'error'
  result: string
}

function validatePath(raw: unknown): { path: string } | { error: string } {
  if (typeof raw !== 'string' || !raw.trim()) return { error: 'аргумент "path" обязателен' }
  const path = normalizePath(raw)
  if (path.includes('..')) return { error: 'путь с .. запрещён' }
  return { path }
}

function asString(v: unknown): string {
  return typeof v === 'string' ? v : v == null ? '' : JSON.stringify(v)
}

async function executeTool(call: ToolCall, io: AgentIO): Promise<{ status: 'ok' | 'error'; result: string }> {
  const name = call.name
  const args = call.args || {}
  try {
    switch (name) {
      case 'list_files': {
        return { status: 'ok', result: io.listFilesText() }
      }
      case 'read_file': {
        const p = validatePath(args.path)
        if ('error' in p) return { status: 'error', result: p.error }
        const content = io.readFile(p.path)
        if (content === null) return { status: 'error', result: `файл не найден: ${p.path}` }
        return { status: 'ok', result: clip(content, 12000) }
      }
      case 'write_file': {
        const p = validatePath(args.path)
        if ('error' in p) return { status: 'error', result: p.error }
        if (args.content === undefined) return { status: 'error', result: 'аргумент "content" обязателен' }
        const content = asString(args.content)
        const existed = io.readFile(p.path) !== null
        io.writeFile(p.path, content)
        const bytes = new TextEncoder().encode(content).length
        return {
          status: 'ok',
          result: `${existed ? 'updated' : 'created'} ${p.path} (${bytes} bytes)`,
        }
      }
      case 'delete_file': {
        const p = validatePath(args.path)
        if ('error' in p) return { status: 'error', result: p.error }
        if (!io.deleteFile(p.path)) return { status: 'error', result: `не найдено: ${p.path}` }
        return { status: 'ok', result: `deleted ${p.path}` }
      }
      case 'run_js': {
        const code = asString(args.code)
        if (!code.trim()) return { status: 'error', result: 'пустой код' }
        const run = await runJs(code, 5000)
        const lines: string[] = []
        for (const log of run.logs) lines.push(`[${log.level}] ${log.text}`)
        if (run.error) lines.push(`ERROR: ${run.error}`)
        if (run.timedOut) return { status: 'error', result: clip(lines.join('\n') || 'timeout', 6000) }
        const output = lines.join('\n') || '(без вывода, ошибок нет)'
        return { status: run.error ? 'error' : 'ok', result: clip(output, 6000) }
      }
      case 'generate_image': {
        const prompt = asString(args.prompt).trim()
        if (!prompt) return { status: 'error', result: 'аргумент "prompt" обязателен' }
        let path = '/img/generated.png'
        const p = validatePath(args.path)
        if ('path' in p) path = p.path
        const url = imageUrl(prompt)
        io.writeFile(path, url)
        io.addImage(path, url)
        return { status: 'ok', result: `image saved to ${path}\nURL: ${url}` }
      }
      case 'open_file': {
        const p = validatePath(args.path)
        if ('error' in p) return { status: 'error', result: p.error }
        if (io.readFile(p.path) === null) return { status: 'error', result: `файл не найден: ${p.path}` }
        io.openFile(p.path)
        return { status: 'ok', result: `opened ${p.path} in the editor` }
      }
      case 'open_preview': {
        const p = validatePath(args.path)
        if ('error' in p) return { status: 'error', result: p.error }
        if (io.readFile(p.path) === null) return { status: 'error', result: `файл не найден: ${p.path}` }
        io.openPreview(p.path)
        return { status: 'ok', result: `preview opened: ${p.path}` }
      }
      default:
        return {
          status: 'error',
          result: `unknown tool "${name}". Available: list_files, read_file, write_file, delete_file, run_js, generate_image, open_file, open_preview`,
        }
    }
  } catch (err) {
    return { status: 'error', result: err instanceof Error ? err.message : String(err) }
  }
}

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

interface TurnResult {
  text: string
  tools: ToolOutcome[]
}

/**
 * Run one complete agent turn. Emits events through io.onEvent.
 * Throws on abort / total provider failure (when demo fallback is disabled).
 */
export async function runAgentTurn(
  userText: string,
  history: ChatMessage[],
  io: AgentIO,
): Promise<TurnResult> {
  const req: ChatMsg[] = buildRequestMessages(history, userText)
  const allTools: ToolOutcome[] = []
  let finalText = ''

  const streamOnce = async (gen: AsyncGenerator<string>, markProvider: boolean): Promise<TurnResult> => {
    const parser = new ToolStreamParser()
    const tools: ToolOutcome[] = []
    let text = ''

    const handle = async (chunk: string) => {
      const { texts, tools: calls } = parser.push(chunk)
      for (const t of texts) {
        if (!t) continue
        text += t
        io.onEvent({ type: 'text', text: t })
      }
      for (const call of calls) {
        const id = `tool-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
        io.onEvent({ type: 'tool_start', id, call })
        const t0 = performance.now()
        const out = await executeTool(call, io)
        const durationMs = Math.round(performance.now() - t0)
        const outcome: ToolOutcome = { call, id, ...out }
        tools.push(outcome)
        io.onEvent({ type: 'tool_end', id, name: call.name, status: out.status, result: out.result, durationMs })
      }
    }

    for await (const chunk of gen) {
      if (io.signal.aborted) throw new DOMException('Aborted', 'AbortError')
      await handle(chunk)
    }
    const fin = parser.end()
    await handle('')
    for (const t of fin.texts) {
      if (!t) continue
      text += t
      io.onEvent({ type: 'text', text: t })
    }
    for (const call of fin.tools) {
      const id = `tool-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      io.onEvent({ type: 'tool_start', id, call })
      const t0 = performance.now()
      const out = await executeTool(call, io)
      const durationMs = Math.round(performance.now() - t0)
      const outcome: ToolOutcome = { call, id, ...out }
      tools.push(outcome)
      io.onEvent({ type: 'tool_end', id, name: call.name, status: out.status, result: out.result, durationMs })
    }
    void markProvider
    return { text, tools }
  }

  for (let iter = 0; iter < MAX_ITERATIONS; iter++) {
    if (io.signal.aborted) throw new DOMException('Aborted', 'AbortError')

    let turn: TurnResult
    try {
      turn = await streamOnce(
        streamWithFailover({
          messages: req,
          model: io.settings.model,
          temperature: io.settings.temperature,
          settings: io.settings,
          signal: io.signal,
          onStatus: (id, status) => io.onEvent({ type: 'status', id, status }),
          onProvider: (id, label) => io.onEvent({ type: 'provider', id, label }),
          onWait: (msg) =>
            io.onEvent({
              type: 'status',
              id: 'pollinations',
              status: { state: 'checking', label: 'Pollinations.ai', detail: msg },
            }),
        }),
        true,
      )
    } catch (err) {
      if (isAbortError(err)) throw err
      const failedAll = err instanceof AllProvidersFailedError
      if (failedAll && io.settings.autoDemo) {
        io.onEvent({ type: 'provider', id: 'demo', label: 'Офлайн-демо' })
        turn = await streamOnce(demoStream(userText, iter, io.signal), false)
      } else if (failedAll) {
        throw new Error(
          'Все бесплатные ИИ-сервисы недоступны (лимит или сеть). Откройте настройки и включите «Офлайн-демо», либо повторите позже.',
        )
      } else {
        throw err
      }
    }

    finalText += turn.text
    allTools.push(...turn.tools)

    if (turn.tools.length === 0) {
      io.onEvent({ type: 'done' })
      return { text: finalText, tools: allTools }
    }

    // Feed tool results back to the model.
    req.push({ role: 'assistant', content: turn.text })
    const results = turn.tools
      .map(
        (t) =>
          `<tool_result name="${escapeXml(t.call.name)}" status="${t.status}">${escapeXml(
            clip(t.result, 4000),
          )}</tool_result>`,
      )
      .join('\n')
    req.push({ role: 'user', content: results })
  }

  io.onEvent({ type: 'done' })
  return { text: finalText, tools: allTools }
}

/** Convenience for tests / tooling: pure fs-backed AgentIO factory is in the store. */
export const toolNames = [
  'list_files',
  'read_file',
  'write_file',
  'delete_file',
  'run_js',
  'generate_image',
  'open_file',
  'open_preview',
] as const

export { exists, readFile, writeFile, deletePath, listFilesText, normalizePath, parentPath, baseName }

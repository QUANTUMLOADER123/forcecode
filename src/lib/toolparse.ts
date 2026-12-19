// Streaming parser for the agent's text tool-call protocol.
//
// The model emits tool calls as single lines:
//   TOOL: {"name":"write_file","args":{"path":"/a.txt","content":"..."}}
// Commentary between tool lines is plain markdown streamed to the user.
// The parser is tolerant: it accepts bullets, ```tool fences, and JSON that
// accidentally spans multiple lines (it accumulates until it parses).

export interface ToolCall {
  name: string
  args: Record<string, unknown>
}

export interface ParsedChunk {
  texts: string[]
  tools: ToolCall[]
}

const TOOL_PREFIX = /^\s*(?:[-*•]\s*)?TOOL:\s*/i

/** Extract the first balanced JSON object from a string; return null if none. */
export function extractJson(input: string): string | null {
  const start = input.indexOf('{')
  if (start === -1) return null
  let depth = 0
  let inStr = false
  let esc = false
  for (let i = start; i < input.length; i++) {
    const ch = input[i]
    if (inStr) {
      if (esc) esc = false
      else if (ch === '\\') esc = true
      else if (ch === '"') inStr = false
      continue
    }
    if (ch === '"') inStr = true
    else if (ch === '{') depth++
    else if (ch === '}') {
      depth--
      if (depth === 0) return input.slice(start, i + 1)
    }
  }
  return null
}

export function parseToolPayload(raw: string): ToolCall | null {
  const attempts: string[] = []
  const trimmed = raw.trim()
  if (trimmed) attempts.push(trimmed)
  const extracted = extractJson(raw)
  if (extracted && extracted !== trimmed) attempts.push(extracted)

  for (const candidate of attempts) {
    try {
      const obj = JSON.parse(candidate)
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
        const rec = obj as Record<string, unknown>
        const name = typeof rec.name === 'string' ? rec.name : typeof rec.tool === 'string' ? rec.tool : null
        if (!name) continue
        let args: Record<string, unknown> = {}
        if (rec.args && typeof rec.args === 'object' && !Array.isArray(rec.args)) args = rec.args as Record<string, unknown>
        else if (rec.arguments && typeof rec.arguments === 'string') {
          try {
            const parsedArgs = JSON.parse(rec.arguments)
            if (parsedArgs && typeof parsedArgs === 'object') args = parsedArgs
          } catch {
            /* keep empty args */
          }
        } else if (rec.arguments && typeof rec.arguments === 'object') args = rec.arguments as Record<string, unknown>
        // flatten common shorthand: {"path": "...", "content": "..."} without args
        if (Object.keys(args).length === 0) {
          const { name: _n, tool: _t, arguments: _a, ...rest } = rec
          if (Object.keys(rest).length > 0) args = rest
        }
        return { name, args }
      }
    } catch {
      /* try next candidate */
    }
  }
  return null
}

export class ToolStreamParser {
  private partial = ''
  private toolAccum: string | null = null
  private inToolFence = false

  /** Feed a text chunk; returns whatever became parseable. */
  push(chunk: string): ParsedChunk {
    const out: ParsedChunk = { texts: [], tools: [] }
    if (!chunk) return out
    this.partial += chunk
    let nl: number
    while ((nl = this.partial.indexOf('\n')) !== -1) {
      const line = this.partial.slice(0, nl)
      this.partial = this.partial.slice(nl + 1)
      this.handleLine(line, out, true)
    }
    return out
  }

  /** Flush at end of stream. */
  end(): ParsedChunk {
    const out: ParsedChunk = { texts: [], tools: [] }
    if (this.partial) {
      this.handleLine(this.partial, out, false)
      this.partial = ''
    }
    // Give up on unparseable accumulated tool JSON — show it as text.
    if (this.toolAccum !== null) {
      const tool = parseToolPayload(this.toolAccum)
      if (tool) out.tools.push(tool)
      else {
        const text = '```json\n' + this.toolAccum.trim() + '\n```'
        if (text.trim()) out.texts.push(text)
      }
      this.toolAccum = null
    }
    if (this.inToolFence) {
      this.inToolFence = false
    }
    return out
  }

  private handleLine(line: string, out: ParsedChunk, hadNewline: boolean): void {
    const trimmed = line.trim()

    // Inside a multi-line TOOL json that failed to parse so far.
    if (this.toolAccum !== null) {
      // A closing fence ends the accumulation.
      if (trimmed === '```') {
        const tool = parseToolPayload(this.toolAccum)
        if (tool) out.tools.push(tool)
        else out.texts.push('```json\n' + this.toolAccum.trim() + '\n```')
        this.toolAccum = null
        this.inToolFence = false
        return
      }
      // Another TOOL line means the previous JSON was broken beyond repair.
      if (TOOL_PREFIX.test(line) && this.toolAccum.trim().endsWith('}')) {
        const tool = parseToolPayload(this.toolAccum)
        if (tool) out.tools.push(tool)
        else out.texts.push('```json\n' + this.toolAccum.trim() + '\n```')
        this.toolAccum = null
        // fall through to handle this line normally
      } else {
        this.toolAccum += '\n' + line
        const tool = parseToolPayload(this.toolAccum)
        if (tool) {
          out.tools.push(tool)
          this.toolAccum = null
        }
        return
      }
    }

    // Opening a ```tool fence.
    if (/^```tool\b/.test(trimmed)) {
      this.inToolFence = true
      const rest = trimmed.replace(/^```tool\s*/, '')
      if (rest) this.startTool(rest, out)
      return
    }
    if (this.inToolFence) {
      if (trimmed === '```') {
        this.inToolFence = false
        return
      }
      this.startTool(trimmed, out)
      return
    }

    // Standard TOOL: line.
    const m = line.match(TOOL_PREFIX)
    if (m) {
      const rest = line.slice(m[0].length)
      if (rest.trim()) this.startTool(rest, out)
      return
    }

    // Plain commentary line — keep the newline so markdown structure
    // (paragraphs, lists) survives streaming.
    out.texts.push(hadNewline ? line + '\n' : line)
  }

  private startTool(payload: string, out: ParsedChunk): void {
    const tool = parseToolPayload(payload)
    if (tool) {
      out.tools.push(tool)
      return
    }
    // Incomplete — accumulate following lines until it parses.
    this.toolAccum = payload
    const immediate = parseToolPayload(payload)
    if (immediate) {
      out.tools.push(immediate)
      this.toolAccum = null
    }
  }
}

/** Remove tool-call lines from a final assistant text (for history). */
export function stripToolLines(text: string): string {
  return text
    .split('\n')
    .filter((l) => !TOOL_PREFIX.test(l))
    .join('\n')
    .trim()
}

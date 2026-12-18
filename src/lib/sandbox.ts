// Sandboxed execution of user JS (hidden iframe, no same-origin) and
// assembly of a self-contained HTML preview from virtual files.

import { normalizePath, readFile } from './fs'
import type { VFS } from './types'

export interface RunLog {
  level: 'log' | 'info' | 'warn' | 'error'
  text: string
}

export interface RunResult {
  logs: RunLog[]
  error?: string
  durationMs: number
  timedOut?: boolean
}

/** Escape a JS string so it can be embedded inside an inline <script>. */
function embedJs(code: string): string {
  return JSON.stringify(code).replace(/<\//g, '<\\/')
}

/**
 * Run plain JS in a sandboxed iframe (allow-scripts, no allow-same-origin),
 * capturing console output and errors. Resolves after a short grace period
 * so trailing async logs are not lost.
 */
export function runJs(code: string, timeoutMs = 5000): Promise<RunResult> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined') {
      resolve({ logs: [], error: 'run_js requires a browser environment', durationMs: 0 })
      return
    }
    const iframe = document.createElement('iframe')
    iframe.setAttribute('sandbox', 'allow-scripts')
    iframe.setAttribute('aria-hidden', 'true')
    iframe.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;border:0;opacity:0'

    const logs: RunLog[] = []
    const t0 = Date.now()
    let settled = false
    let flushTimer: ReturnType<typeof setTimeout> | null = null

    const finish = (error?: string, timedOut?: boolean) => {
      if (settled) return
      settled = true
      window.removeEventListener('message', onMessage)
      if (flushTimer) clearTimeout(flushTimer)
      try {
        iframe.remove()
      } catch {
        /* already gone */
      }
      resolve({ logs, error, durationMs: Date.now() - t0, timedOut })
    }

    const onMessage = (e: MessageEvent) => {
      if (e.source !== iframe.contentWindow) return
      const data = e.data as
        | { __fc?: string; level?: RunLog['level']; text?: string; error?: string }
        | undefined
      if (!data || data.__fc !== 'log' && data.__fc !== 'done') return
      if (data.__fc === 'log') {
        logs.push({ level: (data.level as RunLog['level']) || 'log', text: String(data.text ?? '') })
        return
      }
      // done — wait briefly for trailing logs, then finish
      if (flushTimer) clearTimeout(flushTimer)
      flushTimer = setTimeout(() => finish(data.error), 150)
    }

    window.addEventListener('message', onMessage)

    const boot = `<!doctype html><html><head><meta charset="utf-8"></head><body><script>
(function () {
  var post = function (d) { try { parent.postMessage(d, '*'); } catch (e) {} };
  // Opaque origins have no Storage — shim it so apps relying on localStorage run.
  try {
    var mem = {};
    var shim = {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
      setItem: function (k, v) { mem[k] = String(v); },
      removeItem: function (k) { delete mem[k]; },
      clear: function () { mem = {}; },
      key: function (i) { return Object.keys(mem)[i] || null; }
    };
    Object.defineProperty(shim, 'length', { get: function () { return Object.keys(mem).length; } });
    Object.defineProperty(window, 'localStorage', { value: shim, configurable: true });
    Object.defineProperty(window, 'sessionStorage', { value: shim, configurable: true });
  } catch (e) {}
  var fmt = function (a) {
    return Array.prototype.map.call(a, function (x) {
      if (typeof x === 'string') return x;
      try { return JSON.stringify(x, null, 2); } catch (e) { return String(x); }
    }).join(' ');
  };
  ['log', 'info', 'warn', 'error'].forEach(function (k) {
    var orig = console[k].bind(console);
    console[k] = function () { post({ __fc: 'log', level: k, text: fmt(arguments) }); orig.apply(null, arguments); };
  });
  window.onerror = function (msg, src, line) { post({ __fc: 'log', level: 'error', text: msg + ' (line ' + line + ')' }); };
  window.addEventListener('unhandledrejection', function (e) {
    post({ __fc: 'log', level: 'error', text: 'Unhandled rejection: ' + ((e.reason && e.reason.stack) || e.reason) });
  });
  setTimeout(function () {
    try {
      (0, eval)(${embedJs(code)});
      post({ __fc: 'done' });
    } catch (err) {
      post({ __fc: 'done', error: (err && err.stack) || String(err) });
    }
  }, 0);
})();
<\/script></body></html>`

    iframe.srcdoc = boot
    document.body.appendChild(iframe)
    setTimeout(() => finish('Timeout: код не завершился за ' + Math.round(timeoutMs / 1000) + 'с', true), timeoutMs + 250)
  })
}

/**
 * Build a single self-contained HTML document: relative <link href> and
 * <script src> references to files in the VFS are inlined.
 */
export function buildPreviewHtml(vfs: VFS, entryPath: string): string {
  const entry = normalizePath(entryPath)
  let html = readFile(vfs, entry)
  if (html === null) {
    return `<!doctype html><html><body style="font-family:system-ui;background:#0b0f17;color:#94a3b8;display:grid;place-items:center;height:100vh;margin:0"><div style="text-align:center"><h2 style="color:#e2e8f0">Файл не найден</h2><p><code>${escapeHtml(entry)}</code></p></div></body></html>`
  }

  // Inline CSS links: <link ... href="style.css">
  html = html.replace(/<link\b[^>]*href=["']([^"']+)["'][^>]*>/gi, (full, href: string) => {
    const cleaned = href.split('?')[0].split('#')[0]
    if (/^(https?:)?\/\//i.test(href) || href.startsWith('data:')) return full
    if (!/stylesheet/i.test(full)) return full
    const css = readFile(vfs, resolveRelative(entry, cleaned))
    if (css === null) return `/* missing: ${cleaned} */`
    return `<style data-fc-inlined="${escapeHtml(cleaned)}">\n${css}\n</style>`
  })

  // Inline local scripts: <script src="app.js">…</script> (or self-closing form)
  html = html.replace(/<script\b([^>]*)src=["']([^"']+)["']([^>]*)>\s*<\/script>/gi, (full, pre: string, src: string, post: string) => {
    if (/^(https?:)?\/\//i.test(src) || src.startsWith('data:')) return full
    const js = readFile(vfs, resolveRelative(entry, src))
    if (js === null) return `console.error("missing script: ${src}");`
    return `<script data-fc-inlined="${escapeHtml(src)}"${pre}${post}>\n${js.replace(/<\/script/gi, '<\\/script')}\n</script>`
  })

  // Local <img src="/path.png">: image files store a URL (or data:) as content.
  html = html.replace(/<img\b([^>]*?)src=["']([^"']+)["']([^>]*?)>/gi, (full, pre: string, src: string, post: string) => {
    if (/^(https?:)?\/\//i.test(src) || src.startsWith('data:') || src.startsWith('blob:')) return full
    const stored = readFile(vfs, resolveRelative(entry, src))
    if (stored === null) return full
    const target = stored.trim()
    if (/^(https?:)?\/\//i.test(target) || target.startsWith('data:') || target.startsWith('blob:')) {
      return `<img${pre}src="${escapeHtml(target)}"${post}>`
    }
    return full
  })

  // Bridge: shim localStorage (opaque origin has none) + forward runtime errors.
  const bridge = `<script>(function(){try{var mem={};var shim={getItem:function(k){return Object.prototype.hasOwnProperty.call(mem,k)?mem[k]:null},setItem:function(k,v){mem[k]=String(v)},removeItem:function(k){delete mem[k]},clear:function(){mem={}},key:function(i){return Object.keys(mem)[i]||null}};Object.defineProperty(shim,"length",{get:function(){return Object.keys(mem).length}});Object.defineProperty(window,"localStorage",{value:shim,configurable:true});Object.defineProperty(window,"sessionStorage",{value:shim,configurable:true});}catch(e){}})();window.addEventListener('error',function(e){try{parent.postMessage({__fc:'preview-error',message:e.message+' (line '+e.lineno+')'},'*')}catch(x){}});<\/script>`
  if (/<head[^>]*>/i.test(html)) html = html.replace(/<head[^>]*>/i, (m) => m + bridge)
  else html = bridge + html

  return html
}

function resolveRelative(fromFile: string, rel: string): string {
  if (rel.startsWith('/')) return normalizePath(rel)
  const base = fromFile.slice(0, fromFile.lastIndexOf('/')) || ''
  return normalizePath(base + '/' + rel)
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

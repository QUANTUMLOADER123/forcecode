// Global app state: virtual FS, chat, editor tabs, terminal, settings.

import { create } from 'zustand'
import { runAgentTurn, type AgentEvent, type AgentIO, imageUrl } from './agent'
import { getProject } from './projects'
import { AllProvidersFailedError, fetchModels, isAbortError } from './providers'
import {
  buildTree,
  createVFS,
  deletePath,
  exists,
  formatSize,
  listFiles,
  listFilesText,
  normalizePath,
  readFile,
  renamePath,
  vfsStats,
  writeFile,
} from './fs'
import { runJs } from './sandbox'
import {
  DEFAULT_SETTINGS,
  type ChatMessage,
  type ChatSegment,
  type GalleryImage,
  type ModelOption,
  type ProviderStatus,
  type Settings,
  type TerminalLine,
  type Toast,
  type TreeNode,
  type VFS,
} from './types'

const LS_KEY = 'forcecode.v1'

function uid(): string {
  try {
    return crypto.randomUUID()
  } catch {
    return `id-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
  }
}

const WELCOME_HTML = `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Forcecode Workspace</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <main>
    <span class="badge">workspace готов</span>
    <h1>Привет, это <em>Forcecode</em></h1>
    <p>Опиши задачу агенту справа — и файлы появятся здесь. Запуск: <b>Ctrl+Enter</b>.</p>
    <div class="row">
      <button onclick="say()">Проверить кнопку</button>
      <span id="out"></span>
    </div>
  </main>
  <script src="app.js"></script>
</body>
</html>`

const WELCOME_CSS = `* { box-sizing: border-box; margin: 0; padding: 0; }

body {
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  background: radial-gradient(1000px 500px at 50% -20%, #164e63, #07090f 70%);
  color: #e2e8f0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 24px;
}

main {
  max-width: 560px;
  text-align: center;
  background: rgba(13, 19, 29, 0.8);
  border: 1px solid rgba(148, 163, 184, 0.18);
  border-radius: 20px;
  padding: 40px 34px;
  box-shadow: 0 30px 80px rgba(0, 0, 0, 0.45);
}

.badge {
  display: inline-block;
  font-size: 12px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: #67e8f9;
  border: 1px solid rgba(34, 211, 238, 0.4);
  border-radius: 999px;
  padding: 5px 12px;
  margin-bottom: 18px;
}

h1 { font-size: 34px; line-height: 1.2; margin-bottom: 12px; }

h1 em {
  font-style: normal;
  background: linear-gradient(90deg, #22d3ee, #a78bfa);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

p { color: #94a3b8; line-height: 1.6; margin-bottom: 22px; }
p b { color: #e2e8f0; }

.row { display: flex; gap: 12px; align-items: center; justify-content: center; }

button {
  background: linear-gradient(135deg, #22d3ee, #818cf8);
  color: #04121a;
  font-weight: 700;
  border: 0;
  border-radius: 10px;
  padding: 11px 20px;
  font-size: 15px;
  cursor: pointer;
}
button:hover { filter: brightness(1.1); }

#out { color: #34d399; font-weight: 600; }`

const WELCOME_JS = `function say() {
  const out = document.getElementById('out');
  out.textContent = 'Работает! 🎉';
  console.log('Кнопка нажта — workspace живой');
}
console.log('Forcecode workspace загружен');`

const WELCOME_README = `# Forcecode workspace

Это виртуальная файловая система внутри браузера.

## Быстрый старт
1. Опишите задачу агенту в чате справа.
2. Файлы появятся в панели слева.
3. **Ctrl+Enter** — запустить текущий файл, **Ctrl+K** — командная палитра.

## Шаблоны
В чате есть быстрые кнопки: змейка, лендинг, todo, калькулятор.

Все ИИ-модели в приложении бесплатные и работают без API-ключей.
`

function defaultVFS(): VFS {
  let vfs = createVFS()
  vfs = writeFile(vfs, '/index.html', WELCOME_HTML)
  vfs = writeFile(vfs, '/style.css', WELCOME_CSS)
  vfs = writeFile(vfs, '/app.js', WELCOME_JS)
  vfs = writeFile(vfs, '/README.md', WELCOME_README)
  return vfs
}

function welcomeMessage(): ChatMessage {
  return {
    id: uid(),
    role: 'assistant',
    ts: Date.now(),
    providerLabel: 'Forcecode',
    segments: [
      {
        kind: 'text',
        text: `Привет! Я **Forcecode** — AI-агент прямо внутри этой IDE. ⚡

Работаю на **полностью бесплатных моделях** (Pollinations.ai и открытые альтернативы) — **без API-ключей**.

**Как пользоваться:**
- опишите задачу — я напишу файлы слева и открою **Превью**
- **Ctrl+Enter** — запустить файл, **Ctrl+K** — командная палитра
- песочница выполняет JavaScript по-настоящему, ошибки видны в **Терминале**

С чего начнём?`,
      },
    ],
  }
}

interface Persisted {
  vfs: VFS
  chat: ChatMessage[]
  settings: Settings
  openTabs: string[]
  activeTab: string | null
  images: GalleryImage[]
  sidebarWidth: number
  chatWidth: number
}

interface StoreState extends Persisted {
  // layout
  sidebarOpen: boolean
  chatOpen: boolean
  bottomOpen: boolean
  bottomTab: 'terminal' | 'preview' | 'images'
  paletteOpen: boolean
  settingsOpen: boolean

  // terminal / preview
  terminal: TerminalLine[]
  previewPath: string | null
  previewNonce: number

  // agent
  running: boolean
  abort: AbortController | null
  providerStatus: Record<string, ProviderStatus>
  providerLabel: string | null
  demoActive: boolean
  models: ModelOption[]
  toasts: Toast[]

  // actions
  openFile(path: string): void
  closeTab(path: string): void
  setActiveTab(path: string): void
  updateFile(path: string, content: string): void
  createFile(path: string, content?: string): void
  removePath(path: string): void
  renamePath(from: string, to: string): void
  runActiveFile(): void
  openPreview(path: string): void
  setBottomTab(tab: 'terminal' | 'preview' | 'images'): void
  toggleSidebar(): void
  toggleChat(): void
  toggleBottom(): void
  setPaletteOpen(v: boolean): void
  setSettingsOpen(v: boolean): void
  setSidebarWidth(w: number): void
  setChatWidth(w: number): void

  pushTerminal(level: TerminalLine['level'], text: string): void
  clearTerminal(): void
  addToast(text: string, level?: Toast['level']): void

  sendMessage(text: string): void
  stopAgent(): void
  clearChat(): void
  updateSettings(patch: Partial<Settings>): void
  loadModels(): Promise<void>
  loadProject(id: string): Promise<void>
  resetWorkspace(): void
}

function loadPersisted(): Persisted {
  const base: Persisted = {
    vfs: defaultVFS(),
    chat: [welcomeMessage()],
    settings: { ...DEFAULT_SETTINGS },
    openTabs: ['/index.html'],
    activeTab: '/index.html',
    images: [],
    sidebarWidth: 264,
    chatWidth: 430,
  }
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (!raw) return base
    const data = JSON.parse(raw) as Partial<Persisted>
    if (!data || typeof data !== 'object') return base
    const vfs = data.vfs && typeof data.vfs === 'object' ? { ...createVFS(), ...data.vfs } : base.vfs
    if (!vfs['/']) vfs['/'] = { type: 'dir', mtime: Date.now() }
    const chat = Array.isArray(data.chat) && data.chat.length ? data.chat : base.chat
    return {
      vfs,
      chat: chat.slice(-60),
      settings: { ...DEFAULT_SETTINGS, ...(data.settings || {}) },
      openTabs: Array.isArray(data.openTabs) ? data.openTabs.filter((p) => vfs[p] && vfs[p].type === 'file') : base.openTabs,
      activeTab: data.activeTab && vfs[data.activeTab]?.type === 'file' ? data.activeTab : base.activeTab,
      images: Array.isArray(data.images) ? data.images.slice(0, 60) : [],
      sidebarWidth: typeof data.sidebarWidth === 'number' ? data.sidebarWidth : 264,
      chatWidth: typeof data.chatWidth === 'number' ? data.chatWidth : 430,
    }
  } catch {
    return base
  }
}

let saveTimer: ReturnType<typeof setTimeout> | null = null

function scheduleSave(get: () => StoreState): void {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    const s = get()
    const blob: Persisted = {
      vfs: s.vfs,
      chat: s.chat.slice(-50),
      settings: s.settings,
      openTabs: s.openTabs,
      activeTab: s.activeTab,
      images: s.images.slice(0, 60),
      sidebarWidth: s.sidebarWidth,
      chatWidth: s.chatWidth,
    }
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(blob))
    } catch {
      // Quota exceeded — drop the oldest half of chat and retry once.
      try {
        blob.chat = blob.chat.slice(-15)
        localStorage.setItem(LS_KEY, JSON.stringify(blob))
        s.addToast('Хранилище переполнено — история чата сокращена', 'info')
      } catch {
        /* give up silently */
      }
    }
  }, 450)
}

export const useStore = create<StoreState>((set, get) => {
  const persist = () => scheduleSave(get)

  const patch = (p: Partial<StoreState>) => {
    set(p)
    persist()
  }

  const updateMessage = (id: string, fn: (m: ChatMessage) => ChatMessage) => {
    set((s) => ({ chat: s.chat.map((m) => (m.id === id ? fn(m) : m)) }))
    persist()
  }

  const appendSegment = (id: string, seg: ChatSegment) => {
    set((s) => ({
      chat: s.chat.map((m) => (m.id === id ? { ...m, segments: [...m.segments, seg] } : m)),
    }))
    persist()
  }

  const handleEvent = (msgId: string, e: AgentEvent) => {
    switch (e.type) {
      case 'provider': {
        updateMessage(msgId, (m) => ({ ...m, providerLabel: e.label }))
        if (e.id === 'demo') set({ demoActive: true })
        get().pushTerminal('info', `провайдер: ${e.label}`)
        break
      }
      case 'status': {
        set((s) => ({ providerStatus: { ...s.providerStatus, [e.id]: e.status } }))
        if (e.status.detail) get().pushTerminal('warn', e.status.detail)
        break
      }
      case 'text': {
        if (!e.text) break
        const s = get()
        const msg = s.chat.find((m) => m.id === msgId)
        if (!msg) break
        const last = msg.segments[msg.segments.length - 1]
        if (last && last.kind === 'text') {
          const next = { ...last, text: last.text + e.text }
          updateMessage(msgId, (m) => ({ ...m, segments: [...m.segments.slice(0, -1), next] }))
        } else {
          appendSegment(msgId, { kind: 'text', text: e.text })
        }
        break
      }
      case 'tool_start': {
        appendSegment(msgId, {
          kind: 'tool',
          id: e.id,
          name: e.call.name,
          args: e.call.args,
          status: 'running',
        })
        break
      }
      case 'tool_end': {
        updateMessage(msgId, (m) => ({
          ...m,
          segments: m.segments.map((seg) =>
            seg.kind === 'tool' && seg.id === e.id
              ? { ...seg, status: e.status, result: e.result, durationMs: e.durationMs }
              : seg,
          ),
        }))
        const symbol = e.status === 'ok' ? '✔' : '✖'
        const firstLine = e.result.split('\n')[0]
        get().pushTerminal(e.status === 'ok' ? 'ok' : 'error', `${symbol} ${e.name} · ${firstLine}`)
        break
      }
      case 'error': {
        appendSegment(msgId, { kind: 'text', text: `\n\n> ⚠️ **Ошибка:** ${e.message}` })
        break
      }
      case 'done':
        break
    }
  }

  return {
    ...loadPersisted(),

    sidebarOpen: true,
    chatOpen: true,
    bottomOpen: true,
    bottomTab: 'terminal',
    paletteOpen: false,
    settingsOpen: false,

    terminal: [],
    previewPath: null,
    previewNonce: 0,

    running: false,
    abort: null,
    providerStatus: {},
    providerLabel: null,
    demoActive: false,
    models: [],
    toasts: [],

    openFile(path) {
      const p = normalizePath(path)
      const s = get()
      if (!s.vfs[p] || s.vfs[p].type !== 'file') return
      const openTabs = s.openTabs.includes(p) ? s.openTabs : [...s.openTabs, p]
      patch({ openTabs, activeTab: p, sidebarOpen: s.sidebarOpen })
    },

    closeTab(path) {
      const s = get()
      const idx = s.openTabs.indexOf(path)
      if (idx === -1) return
      const openTabs = s.openTabs.filter((t) => t !== path)
      let activeTab = s.activeTab
      if (activeTab === path) {
        activeTab = openTabs[Math.min(idx, openTabs.length - 1)] ?? null
      }
      patch({ openTabs, activeTab })
    },

    setActiveTab(path) {
      patch({ activeTab: path })
    },

    updateFile(path, content) {
      set((s) => ({ vfs: writeFile(s.vfs, path, content) }))
      persist()
    },

    createFile(path, content = '') {
      const p = normalizePath(path)
      if (exists(get().vfs, p)) {
        get().addToast('Файл уже существует', 'error')
        return
      }
      patch({ vfs: writeFile(get().vfs, p, content) })
      get().openFile(p)
      get().pushTerminal('info', `создан ${p}`)
    },

    removePath(path) {
      const p = normalizePath(path)
      const s = get()
      if (!s.vfs[p]) return
      patch({
        vfs: deletePath(s.vfs, p),
        openTabs: s.openTabs.filter((t) => t !== p && !t.startsWith(p + '/')),
        activeTab: s.activeTab === p || s.activeTab?.startsWith(p + '/') ? null : s.activeTab,
        previewPath: s.previewPath === p ? null : s.previewPath,
      })
      get().pushTerminal('warn', `удалено ${p}`)
    },

    renamePath(from, to) {
      const s = get()
      const src = normalizePath(from)
      const dst = normalizePath(to)
      if (!s.vfs[src] || s.vfs[dst]) return
      const mapPath = (p: string) =>
        p === src ? dst : p.startsWith(src + '/') ? dst + p.slice(src.length) : p
      patch({
        vfs: renamePath(s.vfs, src, dst),
        openTabs: s.openTabs.map(mapPath),
        activeTab: s.activeTab ? mapPath(s.activeTab) : null,
        previewPath: s.previewPath ? mapPath(s.previewPath) : null,
      })
      get().openFile(dst)
      get().pushTerminal('info', `${src} → ${dst}`)
    },

    runActiveFile() {
      const s = get()
      const path = s.activeTab
      if (!path) {
        get().addToast('Откройте файл для запуска', 'info')
        return
      }
      const ext = path.split('.').pop()?.toLowerCase()
      if (ext === 'html' || ext === 'htm') {
        get().openPreview(path)
        get().pushTerminal('ok', `▶ preview ${path}`)
        return
      }
      if (ext === 'js' || ext === 'mjs' || ext === 'json') {
        const content = readFile(s.vfs, path)
        if (content === null) return
        get().pushTerminal('info', `▶ run ${path}`)
        void (async () => {
          const result = await runJs(content, 5000)
          for (const log of result.logs) {
            get().pushTerminal(log.level === 'error' ? 'error' : log.level === 'warn' ? 'warn' : 'info', log.text)
          }
          if (result.error) get().pushTerminal('error', result.error)
          else get().pushTerminal('ok', `✔ завершено за ${result.durationMs} мс`)
        })()
        return
      }
      get().pushTerminal('warn', `запуск для .${ext} не поддерживается — откройте в Превью или JS`)
      get().addToast('Этот файл нельзя запустить напрямую', 'info')
    },

    openPreview(path) {
      patch({
        previewPath: normalizePath(path),
        previewNonce: get().previewNonce + 1,
        bottomTab: 'preview',
        bottomOpen: true,
      })
    },

    setBottomTab(tab) {
      patch({ bottomTab: tab, bottomOpen: true })
    },

    toggleSidebar() {
      patch({ sidebarOpen: !get().sidebarOpen })
    },

    toggleChat() {
      patch({ chatOpen: !get().chatOpen })
    },

    toggleBottom() {
      patch({ bottomOpen: !get().bottomOpen })
    },

    setPaletteOpen(v) {
      set({ paletteOpen: v })
    },

    setSettingsOpen(v) {
      set({ settingsOpen: v })
    },

    setSidebarWidth(w) {
      patch({ sidebarWidth: Math.min(420, Math.max(200, w)) })
    },

    setChatWidth(w) {
      patch({ chatWidth: Math.min(640, Math.max(320, w)) })
    },

    pushTerminal(level, text) {
      set((s) => ({
        terminal: [...s.terminal, { id: uid(), level, text, ts: Date.now() }].slice(-500),
      }))
      // terminal is transient — no persistence
    },

    clearTerminal() {
      set({ terminal: [] })
    },

    addToast(text, level = 'info') {
      const id = uid()
      set((s) => ({ toasts: [...s.toasts, { id, text, level }] }))
      setTimeout(() => {
        set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))
      }, 3800)
    },

    sendMessage(text) {
      const t = text.trim()
      if (!t || get().running) return

      const userMsg: ChatMessage = { id: uid(), role: 'user', ts: Date.now(), segments: [{ kind: 'text', text: t }] }
      const assistant: ChatMessage = { id: uid(), role: 'assistant', ts: Date.now(), segments: [] }
      const history = get().chat
      const ctrl = new AbortController()

      set((s) => ({ chat: [...s.chat, userMsg, assistant], running: true, abort: ctrl }))
      persist()
      get().pushTerminal('agent', `▸ ${t.length > 120 ? t.slice(0, 120) + '…' : t}`)

      const io: AgentIO = {
        settings: get().settings,
        signal: ctrl.signal,
        onEvent: (e) => handleEvent(assistant.id, e),
        readFile: (p) => readFile(get().vfs, p),
        writeFile: (p, c) => {
          set((s) => ({ vfs: writeFile(s.vfs, p, c) }))
          persist()
        },
        deleteFile: (p) => {
          const has = exists(get().vfs, p)
          if (has) {
            set((s) => ({ vfs: deletePath(s.vfs, p) }))
            persist()
          }
          return has
        },
        listFilesText: () => listFilesText(get().vfs),
        openFile: (p) => get().openFile(p),
        openPreview: (p) => get().openPreview(p),
        addImage: (p, u) => {
          set((s) => ({ images: [{ path: p, url: u, ts: Date.now() }, ...s.images].slice(0, 60) }))
          persist()
        },
      }

      void (async () => {
        try {
          await runAgentTurn(t, history, io)
          const s = get()
          const msg = s.chat.find((m) => m.id === assistant.id)
          const hasText = msg?.segments.some((seg) => seg.kind === 'text' && seg.text.trim())
          if (!hasText && msg?.segments.length === 0) {
            updateMessage(assistant.id, (m) => ({
              ...m,
              segments: [{ kind: 'text', text: '_(пустой ответ модели)_' }],
            }))
          }
        } catch (err) {
          if (isAbortError(err)) {
            get().pushTerminal('warn', '⏹ остановлено пользователем')
            updateMessage(assistant.id, (m) => ({
              ...m,
              segments: [...m.segments, { kind: 'text', text: '\n\n⏹ *остановлено*' }],
            }))
          } else if (err instanceof AllProvidersFailedError) {
            get().pushTerminal('error', '✖ все бесплатные сервисы недоступны')
            updateMessage(assistant.id, (m) => ({
              ...m,
              error: true,
              segments: [
                ...m.segments,
                {
                  kind: 'text',
                  text: '**Все бесплатные ИИ-сервисы недоступны.** Попробуйте позже или включите «Офлайн-демо» в настройках (⚙).',
                },
              ],
            }))
          } else {
            const message = err instanceof Error ? err.message : String(err)
            get().pushTerminal('error', `✖ ${message}`)
            updateMessage(assistant.id, (m) => ({
              ...m,
              error: true,
              segments: [...m.segments, { kind: 'text', text: `\n\n> ⚠️ **Сбой хода:** ${message}` }],
            }))
          }
        } finally {
          set({ running: false, abort: null })
          persist()
        }
      })()
    },

    stopAgent() {
      get().abort?.abort()
    },

    clearChat() {
      patch({ chat: [welcomeMessage()] })
    },

    updateSettings(patchPart) {
      patch({ settings: { ...get().settings, ...patchPart } })
    },

    async loadModels() {
      const models = await fetchModels()
      set({ models })
      const current = get().settings.model
      if (models.length > 0 && !models.some((m) => m.id === current)) {
        get().updateSettings({ model: models[0].id })
        get().addToast(`Модель «${current}» недоступна → «${models[0].id}»`, 'info')
      }
    },

    async loadProject(id) {
      const project = getProject(id)
      if (!project) return
      let vfs = get().vfs
      for (const [path, content] of Object.entries(project.files)) {
        vfs = writeFile(vfs, path, content)
      }
      patch({ vfs, openTabs: [...new Set([...get().openTabs, ...Object.keys(project.files)])], activeTab: project.entry })
      get().openFile(project.entry)
      get().pushTerminal('ok', `шаблон загружен: ${project.label}`)
      get().addToast(`Шаблон «${project.label}» загружен`, 'ok')
    },

    resetWorkspace() {
      patch({
        vfs: defaultVFS(),
        chat: [welcomeMessage()],
        openTabs: ['/index.html'],
        activeTab: '/index.html',
        images: [],
        previewPath: null,
      })
      get().clearTerminal()
      get().addToast('Workspace сброшен', 'ok')
    },
  }
})

// Derived helpers as selectors (memoized per vfs identity — chat streaming
// must not rebuild the tree on every token).
const treeCache = new WeakMap<VFS, TreeNode[]>()
const statsCache = new WeakMap<VFS, ReturnType<typeof vfsStats>>()
const filesCache = new WeakMap<VFS, string[]>()

export const selectTree = (s: StoreState): TreeNode[] => {
  let t = treeCache.get(s.vfs)
  if (!t) {
    t = buildTree(s.vfs)
    treeCache.set(s.vfs, t)
  }
  return t
}

export const selectStats = (s: StoreState) => {
  let st = statsCache.get(s.vfs)
  if (!st) {
    st = vfsStats(s.vfs)
    statsCache.set(s.vfs, st)
  }
  return st
}

export const selectFileList = (s: StoreState): string[] => {
  let f = filesCache.get(s.vfs)
  if (!f) {
    f = listFiles(s.vfs)
    filesCache.set(s.vfs, f)
  }
  return f
}
export { formatSize, imageUrl }
export type { StoreState }

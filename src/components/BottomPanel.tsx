import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronDown,
  ChevronUp,
  Eraser,
  ExternalLink,
  Image as ImageIcon,
  RefreshCw,
  Terminal,
  Eye,
  Copy,
} from 'lucide-react'
import { useStore } from '../lib/store'
import { buildPreviewHtml } from '../lib/sandbox'

const LEVEL_COLOR: Record<string, string> = {
  info: 'text-slate-400',
  ok: 'text-emerald-400',
  warn: 'text-amber-300',
  error: 'text-red-400',
  agent: 'text-cyan-300',
}

function TerminalView() {
  const terminal = useStore((s) => s.terminal)
  const clearTerminal = useStore((s) => s.clearTerminal)
  const boxRef = useRef<HTMLDivElement>(null)
  const stick = useRef(true)

  useEffect(() => {
    const el = boxRef.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [terminal])

  return (
    <div className="h-full flex flex-col min-h-0">
      <div className="flex-1 overflow-y-auto fc-scroll px-3.5 py-2 fc-term min-h-0" ref={boxRef}
        onScroll={(e) => {
          const el = e.currentTarget
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 30
        }}
      >
        {terminal.length === 0 && (
          <div className="text-fc-faint/70 py-2 leading-relaxed">
            <div>Forcecode terminal · песочница и журнал агента</div>
            <div className="opacity-70">
              подсказки: агент пишет файлы → ▶ Run (Ctrl+Enter) → результат в Превью
            </div>
          </div>
        )}
        {terminal.map((line) => (
          <div key={line.id} className={`whitespace-pre-wrap break-words ${LEVEL_COLOR[line.level] || 'text-slate-400'}`}>
            <span className="text-fc-faint/45 select-none mr-2">
              {new Date(line.ts).toLocaleTimeString('ru-RU', { hour12: false })}
            </span>
            {line.text}
          </div>
        ))}
        <div className="h-2" />
      </div>
      <div className="flex-none flex items-center gap-2 px-3 py-1.5 border-t border-fc-border-soft">
        <span className="text-[11px] font-mono text-fc-faint">
          {terminal.length} строк
        </span>
        <div className="flex-1" />
        <button className="fc-icon-btn !w-6.5 !h-6.5" onClick={clearTerminal} title="Очистить терминал" aria-label="Очистить терминал">
          <Eraser size={12.5} />
        </button>
      </div>
    </div>
  )
}

function PreviewView() {
  const vfs = useStore((s) => s.vfs)
  const previewPath = useStore((s) => s.previewPath)
  const previewNonce = useStore((s) => s.previewNonce)
  const pushTerminal = useStore((s) => s.pushTerminal)

  const [html, setHtml] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  // Debounced rebuild so typing in the editor doesn't thrash the iframe.
  useEffect(() => {
    if (!previewPath) return
    setLoading(true)
    const t = setTimeout(() => {
      setHtml(buildPreviewHtml(vfs, previewPath))
      setLoading(false)
    }, 500)
    return () => clearTimeout(t)
  }, [vfs, previewPath, previewNonce])

  // Runtime errors from the previewed page.
  useEffect(() => {
    const handler = (e: MessageEvent) => {
      const data = e.data as { __fc?: string; message?: string } | undefined
      if (data && data.__fc === 'preview-error' && data.message) {
        pushTerminal('error', `превью: ${data.message}`)
      }
    }
    window.addEventListener('message', handler)
    return () => window.removeEventListener('message', handler)
  }, [pushTerminal])

  const openInTab = () => {
    if (!html) return
    const blob = new Blob([html], { type: 'text/html' })
    const url = URL.createObjectURL(blob)
    window.open(url, '_blank')
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  if (!previewPath) {
    return (
      <div className="h-full grid place-items-center px-6 text-center">
        <div className="space-y-2">
          <Eye size={26} className="mx-auto text-fc-faint" />
          <p className="text-[13px] text-fc-muted">Превью не открыто</p>
          <p className="text-[12px] text-fc-faint max-w-sm">
            Нажмите «Превью» у HTML-файла или попросите агента: <span className="font-mono">open_preview</span>
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="h-full flex flex-col min-h-0">
      <div className="flex-none flex items-center gap-2 px-3 py-1.5 border-b border-fc-border-soft bg-fc-panel/60">
        <span className="font-mono text-[11.5px] text-fc-muted truncate" title={previewPath}>
          {previewPath}
        </span>
        {loading && <span className="fc-spinner" />}
        <div className="flex-1" />
        <button
          className="fc-icon-btn !w-6.5 !h-6.5"
          title="Перезагрузить"
          aria-label="Перезагрузить превью"
          onClick={() => setHtml(buildPreviewHtml(vfs, previewPath))}
        >
          <RefreshCw size={12.5} />
        </button>
        <button className="fc-icon-btn !w-6.5 !h-6.5" title="Открыть в новой вкладке" aria-label="Открыть в новой вкладке" onClick={openInTab}>
          <ExternalLink size={12.5} />
        </button>
      </div>
      <div className="flex-1 min-h-0 bg-white">
        {html !== null ? (
          <iframe
            key={previewNonce + previewPath}
            title="Превью проекта"
            srcDoc={html}
            sandbox="allow-scripts allow-modals allow-forms allow-popups"
            className="w-full h-full border-0"
          />
        ) : (
          <div className="h-full grid place-items-center text-fc-faint text-[13px]">Сборка…</div>
        )}
      </div>
    </div>
  )
}

function ImagesView() {
  const images = useStore((s) => s.images)
  const addToast = useStore((s) => s.addToast)
  const openFile = useStore((s) => s.openFile)
  const [broken, setBroken] = useState<Set<string>>(() => new Set())

  const grid = useMemo(() => images, [images])

  if (grid.length === 0) {
    return (
      <div className="h-full grid place-items-center px-6 text-center">
        <div className="space-y-2">
          <ImageIcon size={26} className="mx-auto text-fc-faint" />
          <p className="text-[13px] text-fc-muted">Изображений пока нет</p>
          <p className="text-[12px] text-fc-faint max-w-sm">
            Попросите агента: <span className="font-mono">«нарисуй неонового кота»</span> — бесплатная
            генерация через Pollinations.ai
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="h-full overflow-y-auto fc-scroll p-3">
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))' }}>
        {grid.map((img) => (
          <figure
            key={img.path + img.ts}
            className="group relative rounded-lg overflow-hidden border border-fc-border bg-fc-elevated fc-anim-in"
          >
            {broken.has(img.path + img.ts) ? (
              <div className="aspect-video grid place-items-center text-[11px] text-fc-faint p-3 text-center">
                изображение недоступно офлайн
              </div>
            ) : (
              <img
                src={img.url}
                alt={img.path}
                loading="lazy"
                className="aspect-video w-full object-cover"
                onError={() => setBroken((prev) => new Set(prev).add(img.path + img.ts))}
              />
            )}
            <figcaption className="flex items-center gap-1.5 px-2 py-1.5 bg-fc-panel border-t border-fc-border-soft">
              <span className="font-mono text-[10.5px] text-fc-muted truncate flex-1" title={img.path}>
                {img.path}
              </span>
              <button
                className="fc-icon-btn !w-5.5 !h-5.5"
                title="Скопировать URL"
                aria-label="Скопировать URL изображения"
                onClick={() => {
                  void navigator.clipboard?.writeText(img.url).then(
                    () => addToast('URL скопирован', 'ok'),
                    () => addToast('Не удалось скопировать', 'error'),
                  )
                }}
              >
                <Copy size={10.5} />
              </button>
              <button
                className="fc-icon-btn !w-5.5 !h-5.5"
                title="Открыть файл"
                aria-label="Открыть файл изображения"
                onClick={() => openFile(img.path)}
              >
                <ExternalLink size={10.5} />
              </button>
            </figcaption>
          </figure>
        ))}
      </div>
    </div>
  )
}

export function BottomPanel() {
  const bottomTab = useStore((s) => s.bottomTab)
  const bottomOpen = useStore((s) => s.bottomOpen)
  const setBottomTab = useStore((s) => s.setBottomTab)
  const toggleBottom = useStore((s) => s.toggleBottom)
  const terminalCount = useStore((s) => s.terminal.length)
  const imageCount = useStore((s) => s.images.length)
  const previewPath = useStore((s) => s.previewPath)

  if (!bottomOpen) return null

  const tabs = [
    { id: 'terminal' as const, label: 'Терминал', icon: Terminal, badge: terminalCount > 0 ? terminalCount : null },
    { id: 'preview' as const, label: 'Превью', icon: Eye, badge: null },
    { id: 'images' as const, label: 'Изображения', icon: ImageIcon, badge: imageCount > 0 ? imageCount : null },
  ]

  return (
    <section className="h-56 flex-none flex flex-col min-h-0 border-t border-fc-border bg-fc-panel">
      <div className="h-8.5 flex-none flex items-center gap-0.5 px-1.5 border-b border-fc-border-soft">
        {tabs.map((t) => {
          const active = bottomTab === t.id
          const Icon = t.icon
          return (
            <button
              key={t.id}
              onClick={() => setBottomTab(t.id)}
              className={`relative flex items-center gap-1.5 px-2.5 h-full text-[12px] transition-colors ${
                active ? 'text-fc-text' : 'text-fc-faint hover:text-fc-muted'
              }`}
            >
              <Icon size={12.5} />
              {t.label}
              {t.badge !== null && (
                <span className="text-[10px] font-mono text-fc-faint bg-fc-elevated border border-fc-border rounded px-1">
                  {t.badge}
                </span>
              )}
              {active && (
                <span className="absolute bottom-0 left-1.5 right-1.5 h-px bg-gradient-to-r from-cyan-400 to-violet-400" />
              )}
            </button>
          )
        })}
        <div className="flex-1" />
        {bottomTab === 'preview' && previewPath && (
          <span className="hidden sm:block font-mono text-[10.5px] text-fc-faint mr-2 truncate max-w-[220px]">
            {previewPath}
          </span>
        )}
        <button className="fc-icon-btn !w-6.5 !h-6.5" onClick={toggleBottom} title="Свернуть панель" aria-label="Свернуть нижнюю панель">
          <ChevronDown size={13} />
        </button>
      </div>
      <div className="flex-1 min-h-0">
        {bottomTab === 'terminal' && <TerminalView />}
        {bottomTab === 'preview' && <PreviewView />}
        {bottomTab === 'images' && <ImagesView />}
      </div>
    </section>
  )
}

export function BottomPanelCollapsed() {
  const toggleBottom = useStore((s) => s.toggleBottom)
  const bottomTab = useStore((s) => s.bottomTab)
  return (
    <button
      onClick={toggleBottom}
      className="h-7 flex-none flex items-center gap-1.5 px-3 border-t border-fc-border bg-fc-panel text-[11.5px] text-fc-faint hover:text-fc-muted transition-colors"
      title="Развернуть панель"
    >
      <ChevronUp size={12} />
      {bottomTab === 'terminal' ? 'Терминал' : bottomTab === 'preview' ? 'Превью' : 'Изображения'}
    </button>
  )
}

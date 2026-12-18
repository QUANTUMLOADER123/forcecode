import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Calculator,
  Eraser,
  Eye,
  FileCode,
  Gamepad2,
  LayoutTemplate,
  ListTodo,
  Play,
  RotateCcw,
  Search,
  Settings,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react'
import { useStore, selectFileList } from '../lib/store'

interface PaletteItem {
  id: string
  label: string
  hint?: string
  icon: typeof FileCode
  group: string
  run(): void
}

export function CommandPalette() {
  const open = useStore((s) => s.paletteOpen)
  const setOpen = useStore((s) => s.setPaletteOpen)
  const files = useStore(selectFileList)
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const items = useMemo<PaletteItem[]>(() => {
    const s = useStore.getState()
    const actions: PaletteItem[] = [
      { id: 'run', label: 'Запустить текущий файл', hint: 'Ctrl+Enter', icon: Play, group: 'Действия', run: () => s.runActiveFile() },
      { id: 'preview', label: 'Открыть превью', icon: Eye, group: 'Действия', run: () => s.openPreview(s.activeTab || '/index.html') },
      { id: 'clear-term', label: 'Очистить терминал', icon: Eraser, group: 'Действия', run: () => s.clearTerminal() },
      { id: 'clear-chat', label: 'Очистить чат', icon: Eraser, group: 'Действия', run: () => s.clearChat() },
      { id: 'settings', label: 'Настройки', hint: 'модели и сервисы', icon: Settings, group: 'Действия', run: () => s.setSettingsOpen(true) },
      { id: 'reset', label: 'Сбросить workspace', icon: RotateCcw, group: 'Действия', run: () => s.resetWorkspace() },
      { id: 'sidebar', label: 'Панель файлов', hint: 'Ctrl+B', icon: FileCode, group: 'Вид', run: () => s.toggleSidebar() },
      { id: 'chat', label: 'Чат агента', icon: Sparkles, group: 'Вид', run: () => s.toggleChat() },
      { id: 'term', label: 'Терминал', icon: Terminal, group: 'Вид', run: () => s.setBottomTab('terminal') },
      { id: 'images', label: 'Изображения', icon: Eye, group: 'Вид', run: () => s.setBottomTab('images') },
      { id: 'tpl-snake', label: 'Шаблон: Змейка', icon: Gamepad2, group: 'Шаблоны', run: () => void s.loadProject('snake') },
      { id: 'tpl-landing', label: 'Шаблон: Лендинг', icon: LayoutTemplate, group: 'Шаблоны', run: () => void s.loadProject('landing') },
      { id: 'tpl-todo', label: 'Шаблон: Todo', icon: ListTodo, group: 'Шаблоны', run: () => void s.loadProject('todo') },
      { id: 'tpl-calc', label: 'Шаблон: Калькулятор', icon: Calculator, group: 'Шаблоны', run: () => void s.loadProject('calc') },
    ]

    const fileItems: PaletteItem[] = files.map((path) => ({
      id: 'file:' + path,
      label: path.split('/').pop() || path,
      hint: path,
      icon: FileCode,
      group: 'Файлы',
      run: () => s.openFile(path),
    }))

    return [...actions, ...fileItems]
  }, [files])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items
    return items.filter(
      (it) => it.label.toLowerCase().includes(q) || (it.hint || '').toLowerCase().includes(q) || it.group.toLowerCase().includes(q),
    )
  }, [items, query])

  useEffect(() => {
    if (open) {
      setQuery('')
      setCursor(0)
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open])

  useEffect(() => {
    setCursor((c) => Math.min(c, Math.max(0, filtered.length - 1)))
  }, [filtered.length])

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-idx="${cursor}"]`)
    el?.scrollIntoView({ block: 'nearest' })
  }, [cursor])

  if (!open) return null

  const runAt = (idx: number) => {
    const item = filtered[idx]
    if (!item) return
    setOpen(false)
    item.run()
  }

  let lastGroup = ''

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] bg-black/60 backdrop-blur-[2px] fc-anim-fade"
      onClick={() => setOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label="Командная палитра"
    >
      <div
        className="w-[min(620px,92vw)] rounded-xl border border-fc-border bg-fc-elevated shadow-[0_30px_90px_rgba(0,0,0,0.6)] overflow-hidden fc-anim-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-3.5 border-b border-fc-border-soft">
          <Search size={15} className="text-fc-faint flex-none" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setCursor((c) => Math.min(c + 1, filtered.length - 1))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setCursor((c) => Math.max(c - 1, 0))
              } else if (e.key === 'Enter') {
                e.preventDefault()
                runAt(cursor)
              } else if (e.key === 'Escape') {
                e.preventDefault()
                setOpen(false)
              }
            }}
            placeholder="Команда, файл, шаблон…"
            className="flex-1 bg-transparent py-3 text-[14px] text-fc-text placeholder:text-fc-faint outline-none"
            aria-label="Поиск команд"
          />
          <button className="fc-icon-btn" onClick={() => setOpen(false)} aria-label="Закрыть">
            <X size={14} />
          </button>
        </div>

        <div ref={listRef} className="max-h-[46vh] overflow-y-auto fc-scroll py-1.5">
          {filtered.length === 0 && (
            <div className="px-4 py-6 text-center text-[13px] text-fc-faint">Ничего не найдено</div>
          )}
          {filtered.map((item, idx) => {
            const showGroup = item.group !== lastGroup
            lastGroup = item.group
            const Icon = item.icon
            return (
              <div key={item.id}>
                {showGroup && (
                  <div className="px-3.5 pt-2 pb-1 text-[10px] uppercase tracking-[0.14em] text-fc-faint">
                    {item.group}
                  </div>
                )}
                <div
                  data-idx={idx}
                  onMouseMove={() => setCursor(idx)}
                  onClick={() => runAt(idx)}
                  className={`mx-1.5 flex items-center gap-2.5 px-2.5 py-2 rounded-lg cursor-pointer text-[13px] ${
                    idx === cursor ? 'bg-cyan-500/12 text-fc-text' : 'text-fc-muted'
                  }`}
                >
                  <Icon size={14} className={idx === cursor ? 'text-cyan-300' : 'text-fc-faint'} />
                  <span className="flex-1 truncate">{item.label}</span>
                  {item.hint && <span className="text-[11px] font-mono text-fc-faint truncate max-w-[45%]">{item.hint}</span>}
                </div>
              </div>
            )
          })}
        </div>

        <div className="px-3.5 py-2 border-t border-fc-border-soft flex items-center gap-3 text-[10.5px] text-fc-faint">
          <span>↑↓ навигация</span>
          <span>Enter — выполнить</span>
          <span>Esc — закрыть</span>
          <div className="flex-1" />
          <span className="font-mono">forcecode</span>
        </div>
      </div>
    </div>
  )
}

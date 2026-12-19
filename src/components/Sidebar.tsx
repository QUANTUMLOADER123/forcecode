import { useMemo, useState, type KeyboardEvent } from 'react'
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  FileCode,
  FileJson,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  Image as ImageIcon,
  Pencil,
  Trash2,
} from 'lucide-react'
import { useStore, selectTree, selectStats } from '../lib/store'
import { extName, formatSize, normalizePath, parentPath } from '../lib/fs'
import type { TreeNode } from '../lib/types'

function iconFor(node: TreeNode) {
  if (node.type === 'dir') return null
  const ext = extName(node.path)
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'ico'].includes(ext)) return <ImageIcon size={13} className="text-pink-400/85" />
  if (ext === 'json') return <FileJson size={13} className="text-amber-300/85" />
  if (['js', 'mjs', 'ts', 'tsx', 'jsx', 'html', 'css', 'py', 'sh'].includes(ext))
    return <FileCode size={13} className="text-cyan-300/85" />
  return <FileText size={13} className="text-slate-400" />
}

interface RowProps {
  node: TreeNode
  depth: number
  collapsed: Set<string>
  active: string | null
  renaming: string | null
  draft: string
  setDraft: (v: string) => void
  onToggle(path: string): void
  onOpen(path: string): void
  onStartRename(path: string): void
  onCancel(): void
  onCommitRename(from: string, to: string): void
  onDelete(path: string, isDir: boolean): void
}

function TreeRow(props: RowProps) {
  const { node, depth, collapsed, active } = props
  const isDir = node.type === 'dir'
  const isOpen = isDir && !collapsed.has(node.path)
  const isActive = active === node.path
  const isRenaming = props.renaming === node.path

  return (
    <div>
      <div
        style={{ paddingLeft: 6 + depth * 13 }}
        className={[
          'group flex items-center gap-1.5 pr-1.5 rounded-md mx-1 cursor-pointer transition-colors',
          isActive ? 'bg-cyan-500/12 text-cyan-100' : 'text-fc-muted hover:bg-fc-hover hover:text-fc-text',
        ].join(' ')}
        onClick={() => (isDir ? props.onToggle(node.path) : props.onOpen(node.path))}
        onKeyDown={(e: KeyboardEvent) => {
          if (e.key === 'Enter' && !isDir) props.onOpen(node.path)
        }}
        tabIndex={0}
        role="treeitem"
        aria-expanded={isDir ? isOpen : undefined}
        title={node.path}
      >
        {isDir ? (
          <>
            {isOpen ? (
              <ChevronDown size={12} className="flex-none text-fc-faint" />
            ) : (
              <ChevronRight size={12} className="flex-none text-fc-faint" />
            )}
            {isOpen ? (
              <FolderOpen size={13} className="flex-none text-violet-300/85" />
            ) : (
              <Folder size={13} className="flex-none text-violet-300/85" />
            )}
          </>
        ) : (
          <>
            <span className="w-3 flex-none" />
            {iconFor(node)}
          </>
        )}

        {isRenaming ? (
          <input
            autoFocus
            className="flex-1 min-w-0 bg-fc-elevated border border-cyan-500/50 rounded px-1.5 py-0.5 text-[12.5px] text-fc-text outline-none font-mono"
            value={props.draft}
            onChange={(e) => props.setDraft(e.target.value)}
            onClick={(e) => e.stopPropagation()}
            onBlur={() => props.onCommitRename(node.path, props.draft)}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Enter') props.onCommitRename(node.path, props.draft)
              if (e.key === 'Escape') props.onCancel()
            }}
          />
        ) : (
          <span className="truncate text-[12.5px] flex-1 min-w-0">{node.name}</span>
        )}

        {!isRenaming && (
          <span
            className="hidden group-hover:flex items-center gap-0.5 flex-none"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="fc-icon-btn !w-6 !h-6"
              title="Переименовать"
              aria-label={`Переименовать ${node.name}`}
              onClick={() => props.onStartRename(node.path)}
            >
              <Pencil size={11.5} />
            </button>
            <button
              className="fc-icon-btn !w-6 !h-6 hover:!text-red-400"
              title="Удалить"
              aria-label={`Удалить ${node.name}`}
              onClick={() => props.onDelete(node.path, isDir)}
            >
              <Trash2 size={11.5} />
            </button>
          </span>
        )}
      </div>

      {isDir && isOpen && node.children && (
        <div role="group">
          {node.children.map((child) => (
            <TreeRow key={child.path} {...props} node={child} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  )
}

export function Sidebar() {
  const tree = useStore(selectTree)
  const stats = useStore(selectStats)
  const activeTab = useStore((s) => s.activeTab)
  const openFile = useStore((s) => s.openFile)
  const createFile = useStore((s) => s.createFile)
  const removePath = useStore((s) => s.removePath)
  const renamePath = useStore((s) => s.renamePath)
  const addToast = useStore((s) => s.addToast)
  const loadProject = useStore((s) => s.loadProject)

  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())
  const [creating, setCreating] = useState(false)
  const [draft, setDraft] = useState('')
  const [renaming, setRenaming] = useState<string | null>(null)

  const rootChildren = useMemo(() => tree, [tree])

  const commitCreate = () => {
    const value = draft.trim()
    setCreating(false)
    setDraft('')
    if (!value) return
    const path = normalizePath(value.startsWith('/') ? value : '/' + value)
    createFile(path)
  }

  const commitRename = (from: string, to: string) => {
    setRenaming(null)
    const target = to.trim()
    if (!target || target === from) return
    const dst = target.startsWith('/')
      ? normalizePath(target)
      : normalizePath(parentPath(from) + '/' + target)
    renamePath(from, dst)
  }

  const handleDelete = (path: string, isDir: boolean) => {
    const label = isDir ? `папку ${path} со всем содержимым` : `файл ${path}`
    if (window.confirm(`Удалить ${label}?`)) {
      removePath(path)
      addToast(`Удалено: ${path}`, 'info')
    }
  }

  const pct = Math.min(100, Math.round((stats.bytes / (2 * 1024 * 1024)) * 100))

  return (
    <aside className="h-full flex flex-col bg-fc-panel border-r border-fc-border min-w-0">
      <div className="h-9 flex items-center justify-between pl-3 pr-1.5 flex-none border-b border-fc-border-soft">
        <span className="text-[10.5px] font-semibold tracking-[0.14em] text-fc-faint uppercase">
          Файлы
        </span>
        <div className="flex items-center">
          <button
            className="fc-icon-btn !w-6.5 !h-6.5"
            title="Новый файл (путь через /)"
            aria-label="Новый файл"
            onClick={() => {
              setCreating(true)
              setDraft('')
            }}
          >
            <FilePlus size={13} />
          </button>
          <button
            className="fc-icon-btn !w-6.5 !h-6.5"
            title="Свернуть всё"
            aria-label="Свернуть все папки"
            onClick={() => {
              const dirs = Object.keys(useStore.getState().vfs).filter(
                (p) => p !== '/' && useStore.getState().vfs[p].type === 'dir',
              )
              setCollapsed(new Set(dirs))
            }}
          >
            <ChevronUp size={13} />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto fc-scroll py-1.5" role="tree" aria-label="Файлы проекта">
        {creating && (
          <div className="mx-1 mb-1 flex items-center gap-1.5">
            <input
              autoFocus
              placeholder="src/app.js"
              className="flex-1 min-w-0 bg-fc-elevated border border-cyan-500/50 rounded-md px-2 py-1 text-[12.5px] text-fc-text outline-none font-mono placeholder:text-fc-faint"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commitCreate}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitCreate()
                if (e.key === 'Escape') {
                  setCreating(false)
                  setDraft('')
                }
              }}
            />
          </div>
        )}

        {rootChildren.length === 0 && !creating && (
          <p className="px-3.5 py-3 text-[12px] text-fc-faint leading-relaxed">
            Пусто. Создайте файл или попросите агента построить проект.
          </p>
        )}

        {rootChildren.map((node) => (
          <TreeRow
            key={node.path}
            node={node}
            depth={0}
            collapsed={collapsed}
            active={activeTab}
            renaming={renaming}
            draft={draft}
            setDraft={setDraft}
            onToggle={(path) =>
              setCollapsed((prev) => {
                const next = new Set(prev)
                if (next.has(path)) next.delete(path)
                else next.add(path)
                return next
              })
            }
            onOpen={openFile}
            onStartRename={(path) => {
              setRenaming(path)
              setDraft(path.split('/').pop() || '')
            }}
            onCancel={() => {
              setRenaming(null)
              setDraft('')
            }}
            onCommitRename={commitRename}
            onDelete={handleDelete}
          />
        ))}
      </div>

      <div className="flex-none border-t border-fc-border-soft px-3 py-2.5 space-y-2">
        <div className="flex items-center justify-between text-[11px] text-fc-faint font-mono">
          <span>
            {stats.files} файл(ов) · {stats.dirs} пап(ок)
          </span>
          <span>{formatSize(stats.bytes)}</span>
        </div>
        <div className="h-1 rounded-full bg-fc-elevated overflow-hidden" title={`${pct}% от ~2 МБ лимита localStorage`}>
          <div
            className={`h-full rounded-full transition-all ${pct > 85 ? 'bg-red-400' : pct > 60 ? 'bg-amber-400' : 'bg-gradient-to-r from-cyan-400 to-violet-400'}`}
            style={{ width: `${Math.max(3, pct)}%` }}
          />
        </div>
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          <button className="fc-chip !py-1 !px-2 !text-[11px]" onClick={() => void loadProject('snake')}>
            🎮 змейка
          </button>
          <button className="fc-chip !py-1 !px-2 !text-[11px]" onClick={() => void loadProject('landing')}>
            ☕ лендинг
          </button>
          <button className="fc-chip !py-1 !px-2 !text-[11px]" onClick={() => void loadProject('todo')}>
            ✅ todo
          </button>
        </div>
      </div>
    </aside>
  )
}

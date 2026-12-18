import { useMemo } from 'react'
import { lazy, Suspense } from 'react'
import { CirclePlay, Eye, FileCode, FileText, X } from 'lucide-react'
import { useStore } from '../lib/store'
import { extName, formatSize, languageOf, readFile } from '../lib/fs'

// Monaco (≈4.6 MB) loads lazily so the shell paints instantly.
const Editor = lazy(async () => {
  await import('../lib/monacoSetup')
  return import('@monaco-editor/react')
})

function EditorSkeleton() {
  return (
    <div className="h-full w-full flex flex-col gap-2 p-4 pt-12 fc-anim-fade" aria-hidden="true">
      {[92, 74, 58, 81, 45, 67, 71, 38].map((w, i) => (
        <div
          key={i}
          className="fc-skeleton h-3.5 rounded"
          style={{ width: `${w}%`, animationDelay: `${i * 90}ms` }}
        />
      ))}
    </div>
  )
}

function tabIcon(path: string) {
  const ext = extName(path)
  if (['js', 'mjs', 'ts', 'jsx', 'tsx'].includes(ext))
    return <FileCode size={12.5} className="text-amber-300/90 flex-none" />
  if (['html', 'css'].includes(ext)) return <FileCode size={12.5} className="text-cyan-300/90 flex-none" />
  return <FileText size={12.5} className="text-slate-400 flex-none" />
}

function baseName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1)
}

export function EditorPane() {
  const openTabs = useStore((s) => s.openTabs)
  const activeTab = useStore((s) => s.activeTab)
  const vfs = useStore((s) => s.vfs)
  const setActiveTab = useStore((s) => s.setActiveTab)
  const closeTab = useStore((s) => s.closeTab)
  const updateFile = useStore((s) => s.updateFile)
  const runActiveFile = useStore((s) => s.runActiveFile)
  const openPreview = useStore((s) => s.openPreview)
  const running = useStore((s) => s.running)

  const content = activeTab ? readFile(vfs, activeTab) : null
  const language = activeTab ? languageOf(activeTab) : 'plaintext'
  const stats = useMemo(() => (content !== null ? new TextEncoder().encode(content).length : 0), [content])
  const isHtml = activeTab !== null && ['html', 'htm'].includes(extName(activeTab))

  return (
    <section className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#0a0e15]">
      {/* tab bar */}
      <div className="h-9 flex-none flex items-stretch border-b border-fc-border bg-fc-panel overflow-x-auto fc-scroll">
        {openTabs.length === 0 && (
          <div className="flex items-center px-3.5 text-[12px] text-fc-faint">нет открытых файлов</div>
        )}
        {openTabs.map((path) => {
          const isActive = path === activeTab
          return (
            <div
              key={path}
              onClick={() => setActiveTab(path)}
              onAuxClick={(e) => {
                if (e.button === 1) closeTab(path)
              }}
              className={`group relative flex items-center gap-1.5 pl-3 pr-2 min-w-[110px] max-w-[190px] cursor-pointer text-[12.5px] border-r border-fc-border-soft transition-colors ${
                isActive
                  ? 'bg-[#0a0e15] text-fc-text'
                  : 'text-fc-faint hover:text-fc-muted hover:bg-fc-hover/60'
              }`}
              title={path}
            >
              {isActive && (
                <span className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-cyan-400 to-violet-400" />
              )}
              {tabIcon(path)}
              <span className="truncate flex-1">{baseName(path)}</span>
              <button
                className="fc-icon-btn !w-5 !h-5 opacity-0 group-hover:opacity-100 focus:opacity-100"
                onClick={(e) => {
                  e.stopPropagation()
                  closeTab(path)
                }}
                aria-label={`Закрыть ${baseName(path)}`}
                title="Закрыть"
              >
                <X size={11} />
              </button>
            </div>
          )
        })}
        <div className="flex-1 min-w-6" />
      </div>

      {/* editor toolbar */}
      {activeTab && (
        <div className="h-8 flex-none flex items-center gap-2 px-3 border-b border-fc-border-soft bg-[#0a0e15]/80">
          <span className="font-mono text-[11.5px] text-fc-faint truncate" title={activeTab}>
            {activeTab}
          </span>
          <span className="text-[10.5px] font-mono uppercase text-fc-faint border border-fc-border rounded px-1.5 py-px">
            {language}
          </span>
          <span className="text-[10.5px] font-mono text-fc-faint">{formatSize(stats)}</span>
          <div className="flex-1" />
          {isHtml && (
            <button className="fc-btn !py-1 !px-2.5 !text-[12px]" onClick={() => openPreview(activeTab)}>
              <Eye size={12.5} />
              Превью
            </button>
          )}
          <button
            className="fc-btn !py-1 !px-2.5 !text-[12px] !border-cyan-500/40 !text-cyan-200 hover:!bg-cyan-500/10"
            onClick={runActiveFile}
            disabled={running}
            title="Запустить (Ctrl+Enter)"
          >
            <CirclePlay size={12.5} />
            Run
          </button>
        </div>
      )}

      {/* editor */}
      <div className="flex-1 min-h-0 relative">
        {activeTab && content !== null ? (
          <Suspense fallback={<EditorSkeleton />}>
            <Editor
              key={activeTab}
              path={activeTab}
              language={language}
              value={content}
              theme="fc-dark"
              onChange={(value) => updateFile(activeTab, value ?? '')}
              loading={<EditorSkeleton />}
            options={{
              fontSize: 13.2,
              fontFamily: "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, Menlo, monospace",
              fontLigatures: true,
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
              smoothScrolling: true,
              cursorBlinking: 'smooth',
              cursorSmoothCaretAnimation: 'on',
              renderLineHighlight: 'all',
              padding: { top: 10, bottom: 14 },
              bracketPairColorization: { enabled: true },
              automaticLayout: true,
              tabSize: 2,
              wordWrap: 'on',
              scrollbar: { verticalScrollbarSize: 9, horizontalScrollbarSize: 9 },
              overviewRulerLanes: 0,
              fixedOverflowWidgets: true,
            }}
            />
          </Suspense>
        ) : (
          <div className="h-full grid place-items-center px-6 text-center">
            <div className="max-w-md space-y-3">
              <div className="text-4xl">⚡</div>
              <h2 className="text-[17px] font-semibold text-fc-text">
                Откройте файл или попросите агента
              </h2>
              <p className="text-[13px] text-fc-muted leading-relaxed">
                Опишите задачу в чате справа — агент напишет код, проверит его в песочнице и откроет
                результат во вкладке <b className="text-fc-text">Превью</b>.
              </p>
              <div className="flex flex-wrap gap-2 justify-center pt-1">
                <kbd className="fc-chip !py-1 !px-2.5 !text-[11px] font-mono">Ctrl+Enter — запуск</kbd>
                <kbd className="fc-chip !py-1 !px-2.5 !text-[11px] font-mono">Ctrl+K — палитра</kbd>
                <kbd className="fc-chip !py-1 !px-2.5 !text-[11px] font-mono">Ctrl+B — файлы</kbd>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

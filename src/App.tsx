import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { TitleBar } from './components/TitleBar'
import { Sidebar } from './components/Sidebar'
import { EditorPane } from './components/EditorPane'
import { BottomPanel, BottomPanelCollapsed } from './components/BottomPanel'
import { ChatPane } from './components/ChatPane'
import { StatusBar } from './components/StatusBar'
import { CommandPalette } from './components/CommandPalette'
import { SettingsModal } from './components/SettingsModal'
import { Toasts } from './components/Toasts'
import { useStore } from './lib/store'

type DragMode = 'sidebar' | 'chat'

export default function App() {
  const sidebarOpen = useStore((s) => s.sidebarOpen)
  const chatOpen = useStore((s) => s.chatOpen)
  const bottomOpen = useStore((s) => s.bottomOpen)
  const sidebarWidth = useStore((s) => s.sidebarWidth)
  const chatWidth = useStore((s) => s.chatWidth)

  const drag = useRef<{ mode: DragMode; startX: number; startW: number } | null>(null)

  const startDrag = (mode: DragMode) => (e: ReactPointerEvent) => {
    e.preventDefault()
    const s = useStore.getState()
    drag.current = {
      mode,
      startX: e.clientX,
      startW: mode === 'sidebar' ? s.sidebarWidth : s.chatWidth,
    }
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
  }

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = drag.current
      if (!d) return
      const delta = e.clientX - d.startX
      if (d.mode === 'sidebar') useStore.getState().setSidebarWidth(d.startW + delta)
      else useStore.getState().setChatWidth(d.startW - delta)
    }
    const onUp = () => {
      if (!drag.current) return
      drag.current = null
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [])

  // global keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      const key = e.key.toLowerCase()
      const s = useStore.getState()
      if (mod && key === 'k') {
        e.preventDefault()
        s.setPaletteOpen(!s.paletteOpen)
      } else if (mod && key === 'b' && !e.shiftKey) {
        e.preventDefault()
        s.toggleSidebar()
      } else if (mod && e.key === 'Enter') {
        e.preventDefault()
        s.runActiveFile()
      } else if (mod && key === 's') {
        e.preventDefault()
        s.addToast('Сохранено — автосохранение включено', 'ok')
      } else if (e.key === 'Escape') {
        if (s.paletteOpen) s.setPaletteOpen(false)
        else if (s.settingsOpen) s.setSettingsOpen(false)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  // discover free models once
  useEffect(() => {
    void useStore.getState().loadModels()
  }, [])

  const closeMobilePanels = () => {
    const s = useStore.getState()
    if (s.sidebarOpen) s.toggleSidebar()
    if (s.chatOpen) s.toggleChat()
  }

  return (
    <div className="h-full flex flex-col fc-bg overflow-hidden">
      <TitleBar />

      <div className="flex-1 flex min-h-0 relative">
        {/* mobile backdrop */}
        {(sidebarOpen || chatOpen) && (
          <div
            className="fixed inset-0 top-11 bottom-6 bg-black/55 z-30 lg:hidden"
            onClick={closeMobilePanels}
            aria-hidden="true"
          />
        )}

        {sidebarOpen && (
          <>
            <div
              className="h-full flex-none relative z-40 max-lg:absolute max-lg:inset-y-0 max-lg:left-0 max-lg:shadow-[8px_0_40px_rgba(0,0,0,0.5)]"
              style={{ width: sidebarWidth }}
            >
              <Sidebar />
            </div>
            <div
              className="fc-drag z-40 max-lg:hidden"
              style={{ left: sidebarWidth - 3 }}
              onPointerDown={startDrag('sidebar')}
              role="separator"
              aria-orientation="vertical"
              aria-label="Изменить ширину панели файлов"
            />
          </>
        )}

        <main className="flex-1 flex flex-col min-w-0 min-h-0">
          <EditorPane />
          {bottomOpen ? <BottomPanel /> : <BottomPanelCollapsed />}
        </main>

        {chatOpen && (
          <>
            <div
              className="fc-drag z-40 max-lg:hidden"
              style={{ right: chatWidth - 3 }}
              onPointerDown={startDrag('chat')}
              role="separator"
              aria-orientation="vertical"
              aria-label="Изменить ширину чата"
            />
            <div
              className="h-full flex-none relative z-40 max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:shadow-[-8px_0_40px_rgba(0,0,0,0.5)]"
              style={{ width: chatWidth }}
            >
              <ChatPane />
            </div>
          </>
        )}
      </div>

      <StatusBar />

      <CommandPalette />
      <SettingsModal />
      <Toasts />
    </div>
  )
}

import { useEffect, useState } from 'react'
import {
  Command,
  PanelLeft,
  MessagesSquare,
  Settings,
  Sparkles,
  Square,
} from 'lucide-react'
import { useStore } from '../lib/store'
import { PROVIDERS } from '../lib/providers'

function ForceLogo() {
  return (
    <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true" className="flex-none">
      <defs>
        <linearGradient id="fc-logo-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#22d3ee" />
          <stop offset="1" stopColor="#a78bfa" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill="#0b0f17" stroke="#1a2231" />
      <path
        d="M9 10l6 6-6 6M17 22h6"
        stroke="url(#fc-logo-g)"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  )
}

export function ProviderPills() {
  const providerStatus = useStore((s) => s.providerStatus)
  const providerLabel = useStore((s) => s.providerLabel)
  const demoActive = useStore((s) => s.demoActive)

  const items = PROVIDERS.map((p) => ({
    id: p.id,
    label: p.label,
    state: providerStatus[p.id]?.state ?? 'unknown',
  }))

  return (
    <div className="hidden md:flex items-center gap-2 min-w-0" aria-label="Статус ИИ-сервисов">
      {demoActive && (
        <span className="fc-chip !py-1 !px-2.5 !text-[11px] !border-amber-500/40 !text-amber-300 !bg-amber-500/10">
          <span className="fc-dot fc-dot-checking" />
          офлайн-демо
        </span>
      )}
      {items.map((p) => {
        const active = providerLabel === p.label && !demoActive
        return (
          <span
            key={p.id}
            title={`${p.label}: ${
              p.state === 'ok'
                ? 'отвечает'
                : p.state === 'fail'
                  ? 'недоступен'
                  : p.state === 'checking'
                    ? 'проверка…'
                    : 'ожидание'
            }`}
            className={`fc-chip !py-1 !px-2.5 !text-[11px] transition-opacity ${
              active ? '!border-cyan-500/50 !text-cyan-200' : 'opacity-55'
            }`}
          >
            <span
              className={`fc-dot ${
                p.state === 'ok'
                  ? 'fc-dot-ok'
                  : p.state === 'fail'
                    ? 'fc-dot-fail'
                    : p.state === 'checking'
                      ? 'fc-dot-checking'
                      : 'fc-dot-unknown'
              }`}
            />
            {p.label}
          </span>
        )
      })}
    </div>
  )
}

export function TitleBar() {
  const toggleSidebar = useStore((s) => s.toggleSidebar)
  const toggleChat = useStore((s) => s.toggleChat)
  const setPaletteOpen = useStore((s) => s.setPaletteOpen)
  const setSettingsOpen = useStore((s) => s.setSettingsOpen)
  const running = useStore((s) => s.running)
  const stopAgent = useStore((s) => s.stopAgent)
  const [clock, setClock] = useState(() => new Date())

  useEffect(() => {
    const t = setInterval(() => setClock(new Date()), 30_000)
    return () => clearInterval(t)
  }, [])

  return (
    <header className="h-11 flex-none flex items-center gap-2 px-2.5 border-b border-fc-border bg-fc-panel/90 backdrop-blur-sm relative z-30 select-none">
      <button className="fc-icon-btn" onClick={toggleSidebar} aria-label="Переключить панель файлов" title="Файлы (Ctrl+B)">
        <PanelLeft size={15} />
      </button>

      <div className="flex items-center gap-2 pl-0.5 pr-2">
        <ForceLogo />
        <span className="font-semibold text-[14.5px] tracking-tight">
          force<span className="bg-gradient-to-r from-cyan-400 to-violet-400 bg-clip-text text-transparent">code</span>
        </span>
        <span className="hidden lg:inline text-[11px] text-fc-faint font-mono border border-fc-border rounded px-1.5 py-px">
          v1.0
        </span>
      </div>

      <ProviderPills />

      <div className="flex-1" />

      <span className="hidden sm:block text-[11.5px] text-fc-faint font-mono tabular-nums mr-1">
        {clock.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
      </span>

      <button
        className="fc-chip !py-1 !px-2.5 !text-[11.5px]"
        onClick={() => setPaletteOpen(true)}
        title="Командная палитра (Ctrl+K)"
      >
        <Command size={12} />
        <span className="hidden sm:inline">Ctrl+K</span>
      </button>

      {running ? (
        <button className="fc-btn !py-1.5 !px-3 !border-red-500/40 !text-red-300" onClick={stopAgent} title="Остановить агента">
          <Square size={12} fill="currentColor" />
          Стоп
        </button>
      ) : (
        <span
          className="fc-chip !py-1 !px-2.5 !text-[11.5px] !border-emerald-500/35 !text-emerald-300/90"
          title="Модели бесплатные, API-ключи не требуются"
        >
          <Sparkles size={12} />
          <span className="hidden sm:inline">free models</span>
        </span>
      )}

      <button className="fc-icon-btn" onClick={() => setSettingsOpen(true)} aria-label="Настройки" title="Настройки">
        <Settings size={15} />
      </button>

      <button
        className="fc-icon-btn lg:!hidden"
        onClick={toggleChat}
        aria-label="Переключить чат"
        title="Чат"
      >
        <MessagesSquare size={15} />
      </button>
    </header>
  )
}

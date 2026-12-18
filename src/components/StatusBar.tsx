import { useStore } from '../lib/store'
import { PROVIDERS } from '../lib/providers'
import { formatSize, vfsStats } from '../lib/fs'

export function StatusBar() {
  const running = useStore((s) => s.running)
  const providerLabel = useStore((s) => s.providerLabel)
  const demoActive = useStore((s) => s.demoActive)
  const models = useStore((s) => s.models)
  const model = useStore((s) => s.settings.model)
  const vfs = useStore((s) => s.vfs)
  const terminalCount = useStore((s) => s.terminal.length)
  const activeTab = useStore((s) => s.activeTab)

  const stats = vfsStats(vfs)
  const activeProvider = PROVIDERS.find((p) => p.label === providerLabel)
  const statusState = demoActive ? 'fail' : activeProvider ? 'ok' : 'unknown'

  return (
    <footer className="h-6 flex-none flex items-center gap-3 px-3 border-t border-fc-border bg-fc-panel text-[11px] text-fc-faint select-none overflow-x-auto fc-scroll">
      <span className="flex items-center gap-1.5 flex-none">
        <span
          className={`fc-dot ${
            running ? 'fc-dot-checking' : statusState === 'ok' ? 'fc-dot-ok' : statusState === 'fail' ? 'fc-dot-fail' : 'fc-dot-unknown'
          }`}
        />
        {running ? 'агент работает' : demoActive ? 'офлайн-демо' : providerLabel ? `live · ${providerLabel}` : 'ожидание'}
      </span>

      <span className="text-fc-border-foreground/40 opacity-40 flex-none">│</span>

      <span className="font-mono flex-none" title="Выбранная модель">
        {demoActive ? 'demo-script' : model}
      </span>

      <span className="opacity-40 flex-none">│</span>
      <span className="font-mono flex-none">
        {stats.files} файл(ов) · {formatSize(stats.bytes)}
      </span>

      {activeTab && (
        <>
          <span className="opacity-40 flex-none">│</span>
          <span className="font-mono truncate max-w-[200px] flex-none" title={activeTab}>
            {activeTab}
          </span>
        </>
      )}

      <div className="flex-1 min-w-3" />

      <span className="flex-none hidden md:inline">{terminalCount} терминал. строк</span>
      <span className="opacity-40 flex-none hidden md:inline">│</span>
      <span className="flex-none hidden md:inline">{models.length > 0 ? `${models.length} моделей` : 'модели…'}</span>
      <span className="opacity-40 flex-none">│</span>
      <span className="font-mono flex-none">UTF-8</span>
      <span className="opacity-40 flex-none">│</span>
      <span className="flex-none">free · no API keys</span>
    </footer>
  )
}

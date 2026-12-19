import { useStore } from '../lib/store'

export function Toasts() {
  const toasts = useStore((s) => s.toasts)
  if (toasts.length === 0) return null
  return (
    <div className="fixed bottom-9 right-3 z-[60] flex flex-col gap-2 pointer-events-none" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`fc-anim-pop px-3.5 py-2.5 rounded-lg border text-[12.5px] shadow-[0_16px_40px_rgba(0,0,0,0.5)] backdrop-blur-sm max-w-[340px] ${
            t.level === 'ok'
              ? 'bg-emerald-950/80 border-emerald-500/40 text-emerald-100'
              : t.level === 'error'
                ? 'bg-red-950/80 border-red-500/40 text-red-100'
                : 'bg-fc-elevated/95 border-fc-border text-fc-text'
          }`}
        >
          {t.text}
        </div>
      ))}
    </div>
  )
}

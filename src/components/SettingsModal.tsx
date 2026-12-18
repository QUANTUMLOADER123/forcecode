import { useState } from 'react'
import { Check, RotateCcw, Sparkles, X, Zap } from 'lucide-react'
import { useStore } from '../lib/store'
import { PROVIDERS } from '../lib/providers'
import { FALLBACK_MODELS } from '../lib/providers'

export function SettingsModal() {
  const open = useStore((s) => s.settingsOpen)
  const setOpen = useStore((s) => s.setSettingsOpen)
  const settings = useStore((s) => s.settings)
  const updateSettings = useStore((s) => s.updateSettings)
  const providerStatus = useStore((s) => s.providerStatus)
  const models = useStore((s) => s.models)
  const resetWorkspace = useStore((s) => s.resetWorkspace)
  const addToast = useStore((s) => s.addToast)

  const [tokenDraft, setTokenDraft] = useState<string | null>(null)

  if (!open) return null

  const modelList = models.length > 0 ? models : FALLBACK_MODELS

  const close = () => setOpen(false)

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/65 backdrop-blur-[2px] fc-anim-fade p-4"
      onClick={close}
      role="dialog"
      aria-modal="true"
      aria-label="Настройки"
    >
      <div
        className="w-[min(680px,94vw)] max-h-[86vh] overflow-y-auto fc-scroll rounded-2xl border border-fc-border bg-fc-panel shadow-[0_40px_110px_rgba(0,0,0,0.65)] fc-anim-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center gap-2.5 px-5 py-3.5 border-b border-fc-border bg-fc-panel/95 backdrop-blur">
          <Sparkles size={16} className="text-cyan-300" />
          <h2 className="text-[15px] font-semibold flex-1">Настройки</h2>
          <button className="fc-icon-btn" onClick={close} aria-label="Закрыть настройки">
            <X size={15} />
          </button>
        </div>

        <div className="px-5 py-4 space-y-6">
          {/* model */}
          <section>
            <h3 className="text-[11px] uppercase tracking-[0.14em] text-fc-faint mb-2.5">
              Модель (Pollinations.ai)
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {modelList.map((m) => {
                const active = settings.model === m.id
                return (
                  <button
                    key={m.id}
                    onClick={() => updateSettings({ model: m.id })}
                    title={m.description}
                    className={`fc-chip !text-[12px] ${active ? '!border-cyan-400/60 !text-cyan-100 !bg-cyan-500/12' : ''}`}
                  >
                    {active && <Check size={11} className="text-cyan-300" />}
                    {m.label}
                    {m.fast && <Zap size={10} className="text-amber-400" />}
                  </button>
                )
              })}
            </div>
            <p className="text-[11.5px] text-fc-faint mt-2">
              Список загружается из сервиса; если он недоступен — показан статический набор. Модель
              переключится автоматически при ошибке.
            </p>
          </section>

          {/* temperature */}
          <section>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-[11px] uppercase tracking-[0.14em] text-fc-faint">
                Температура
              </h3>
              <span className="font-mono text-[12px] text-fc-muted">{settings.temperature.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.temperature}
              onChange={(e) => updateSettings({ temperature: Number(e.target.value) })}
              className="w-full accent-cyan-400"
              aria-label="Температура модели"
            />
            <div className="flex justify-between text-[10.5px] text-fc-faint">
              <span>точнее</span>
              <span>креативнее</span>
            </div>
          </section>

          {/* providers */}
          <section>
            <h3 className="text-[11px] uppercase tracking-[0.14em] text-fc-faint mb-2.5">
              Бесплатные сервисы (без API-ключей)
            </h3>
            <div className="space-y-1.5">
              {PROVIDERS.map((p) => {
                const enabled = settings.enabledProviders[p.id] !== false
                const status = providerStatus[p.id]?.state || 'unknown'
                return (
                  <label
                    key={p.id}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-lg border border-fc-border bg-fc-elevated/60 cursor-pointer hover:border-cyan-500/30 transition-colors"
                  >
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={(e) =>
                        updateSettings({
                          enabledProviders: { ...settings.enabledProviders, [p.id]: e.target.checked },
                        })
                      }
                      className="accent-cyan-400 w-4 h-4"
                    />
                    <span
                      className={`fc-dot ${
                        status === 'ok'
                          ? 'fc-dot-ok'
                          : status === 'fail'
                            ? 'fc-dot-fail'
                            : status === 'checking'
                              ? 'fc-dot-checking'
                              : 'fc-dot-unknown'
                      }`}
                    />
                    <span className="text-[13px] text-fc-text flex-1">{p.label}</span>
                    <span className="text-[11px] font-mono text-fc-faint">
                      {status === 'ok' ? 'ok' : status === 'fail' ? 'ошибка' : status === 'checking' ? '…' : '—'}
                    </span>
                  </label>
                )
              })}
            </div>
            <p className="text-[11.5px] text-fc-faint mt-2">
              При недоступности всех сервисов включается <b>офлайн-демо</b> — сценарные ответы, чтобы
              интерфейс никогда не был «мёртвым».
            </p>
          </section>

          {/* token */}
          <section>
            <h3 className="text-[11px] uppercase tracking-[0.14em] text-fc-faint mb-2.5">
              Токен Pollinations (необязательно)
            </h3>
            <div className="flex gap-2">
              <input
                type="password"
                value={tokenDraft ?? settings.pollinationsToken}
                onChange={(e) => setTokenDraft(e.target.value)}
                placeholder="JWT для повышенного лимита — не требуется"
                className="flex-1 min-w-0 bg-fc-elevated border border-fc-border rounded-lg px-3 py-2 text-[13px] text-fc-text placeholder:text-fc-faint outline-none focus:border-cyan-500/50 font-mono"
              />
              <button
                className="fc-btn"
                onClick={() => {
                  updateSettings({ pollinationsToken: (tokenDraft ?? '').trim() })
                  setTokenDraft(null)
                  addToast('Токен сохранён локально', 'ok')
                }}
              >
                Сохранить
              </button>
            </div>
            <p className="text-[11.5px] text-fc-faint mt-2">
              Приложение полностью работает без токена — поле только для повышения лимита запросов.
              Токен хранится только в вашем браузере.
            </p>
          </section>

          {/* demo */}
          <section className="flex items-center gap-3 px-3 py-2.5 rounded-lg border border-fc-border bg-fc-elevated/60">
            <input
              type="checkbox"
              checked={settings.autoDemo}
              onChange={(e) => updateSettings({ autoDemo: e.target.checked })}
              className="accent-cyan-400 w-4 h-4"
              id="auto-demo"
            />
            <label htmlFor="auto-demo" className="text-[13px] text-fc-text flex-1 cursor-pointer">
              Авто-переключение в офлайн-демо при недоступности сервисов
            </label>
          </section>

          {/* danger */}
          <section className="pt-1">
            <div className="flex flex-wrap items-center gap-3">
              <button
                className="fc-btn !border-red-500/40 !text-red-300 hover:!bg-red-500/10"
                onClick={() => {
                  if (window.confirm('Сбросить все файлы и чат к начальному состоянию?')) {
                    resetWorkspace()
                    close()
                  }
                }}
              >
                <RotateCcw size={13} />
                Сбросить workspace
              </button>
              <span className="text-[11.5px] text-fc-faint">
                Данные хранятся в localStorage вашего браузера
              </span>
            </div>
          </section>
        </div>

        <div className="px-5 py-3 border-t border-fc-border-soft text-[11.5px] text-fc-faint leading-relaxed">
          <b className="text-fc-muted">Forcecode v1.0</b> · ИИ: Pollinations.ai, Hack Club AI, AirForce —
          открытые бесплатные эндпоинты. Изображения: Pollinations (Flux). Ключи API не используются и
          не хранятся.
        </div>
      </div>
    </div>
  )
}

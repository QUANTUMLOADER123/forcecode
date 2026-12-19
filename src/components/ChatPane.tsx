import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import {
  AlertTriangle,
  Bot,
  Calculator,
  ChevronRight,
  CirclePlay,
  Copy,
  Eraser,
  Eye,
  FileCode,
  FileText,
  Gamepad2,
  Image as ImageIcon,
  LayoutTemplate,
  ListTodo,
  Mic,
  Send,
  Settings,
  Sparkles,
  Square,
  Trash2,
  User,
} from 'lucide-react'
import { useStore } from '../lib/store'
import { Markdown } from './Markdown'
import type { ChatMessage, ToolSegment } from '../lib/types'

const TOOL_META: Record<string, { label: string; icon: typeof FileCode }> = {
  write_file: { label: 'Запись файла', icon: FileCode },
  read_file: { label: 'Чтение файла', icon: FileText },
  list_files: { label: 'Список файлов', icon: FileText },
  delete_file: { label: 'Удаление', icon: Trash2 },
  run_js: { label: 'Запуск JS', icon: CirclePlay },
  generate_image: { label: 'Генерация картинки', icon: ImageIcon },
  open_file: { label: 'Открыть файл', icon: Eye },
  open_preview: { label: 'Открыть превью', icon: Eye },
}

function toolSummary(seg: ToolSegment): string {
  const args = seg.args || {}
  const path = typeof args.path === 'string' ? args.path : ''
  const content = typeof args.content === 'string' ? args.content : ''
  const prompt = typeof args.prompt === 'string' ? args.prompt : ''
  switch (seg.name) {
    case 'write_file':
      return `${path} · ${new Blob([content]).size} B`
    case 'read_file':
    case 'open_file':
    case 'open_preview':
    case 'delete_file':
      return path
    case 'generate_image':
      return prompt.slice(0, 60) + (prompt.length > 60 ? '…' : '')
    case 'run_js':
      return `${typeof args.code === 'string' ? args.code.split('\n').length : 0} строк кода`
    case 'list_files':
      return ''
    default:
      return ''
  }
}

function ToolCard({ seg }: { seg: ToolSegment }) {
  const [open, setOpen] = useState(false)
  const meta = TOOL_META[seg.name] || { label: seg.name, icon: FileCode }
  const Icon = meta.icon
  const running = seg.status === 'running'
  const failed = seg.status === 'error'

  const preview =
    seg.status === 'running'
      ? 'выполняется…'
      : (seg.result || '').split('\n')[0].slice(0, 140)

  return (
    <div
      className={`my-1.5 rounded-lg border overflow-hidden transition-colors ${
        failed
          ? 'border-red-500/35 bg-red-500/[0.05]'
          : running
            ? 'border-cyan-500/35 bg-cyan-500/[0.04]'
            : 'border-fc-border bg-fc-elevated/70'
      }`}
    >
      <button
        className="w-full flex items-center gap-2 px-2.5 py-1.5 text-left hover:bg-white/[0.03] transition-colors"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        {running ? (
          <span className="fc-spinner" />
        ) : (
          <Icon size={13} className={failed ? 'text-red-400' : 'text-cyan-300'} />
        )}
        <span className="text-[12px] font-medium text-fc-text flex-none">{meta.label}</span>
        <span className="font-mono text-[11px] text-fc-faint truncate flex-1 min-w-0" title={preview}>
          {toolSummary(seg) || preview}
        </span>
        {seg.durationMs !== undefined && (
          <span className="font-mono text-[10px] text-fc-faint flex-none">{seg.durationMs} мс</span>
        )}
        <span
          className={`flex-none text-[10.5px] font-semibold ${
            failed ? 'text-red-400' : seg.status === 'ok' ? 'text-emerald-400' : 'text-cyan-300'
          }`}
        >
          {failed ? 'ошибка' : seg.status === 'ok' ? 'ok' : ''}
        </span>
        <span className="text-fc-faint flex-none text-[10px]">{open ? '▾' : '▸'}</span>
      </button>

      {open && (
        <div className="px-3 pb-2.5 pt-0.5 space-y-2 border-t border-fc-border-soft/70 fc-anim-fade">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-fc-faint mt-1.5 mb-1">Аргументы</div>
            <pre className="fc-term text-[11px] text-slate-400 bg-[#080c12] rounded-md p-2 overflow-x-auto fc-scroll max-h-44 overflow-y-auto">
              {JSON.stringify(seg.args, null, 2)}
            </pre>
          </div>
          {seg.result !== undefined && (
            <div>
              <div className="text-[10px] uppercase tracking-wider text-fc-faint mb-1">Результат</div>
              <pre
                className={`fc-term text-[11px] rounded-md p-2 overflow-x-auto fc-scroll max-h-52 overflow-y-auto whitespace-pre-wrap break-words ${
                  failed ? 'bg-red-950/30 text-red-200' : 'bg-[#080c12] text-slate-300'
                }`}
              >
                {seg.result}
              </pre>
              <button
                className="fc-icon-btn !w-6 !h-6 mt-1"
                title="Скопировать результат"
                aria-label="Скопировать результат"
                onClick={() => void navigator.clipboard?.writeText(seg.result || '')}
              >
                <Copy size={11} />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function AssistantMessage({ msg, streaming }: { msg: ChatMessage; streaming: boolean }) {
  const [copied, setCopied] = useState(false)
  const textOnly = msg.segments.filter((s) => s.kind === 'text').map((s) => (s.kind === 'text' ? s.text : '')).join('')

  return (
    <div className="fc-anim-in px-3.5 py-2.5 group">
      <div className="flex gap-2.5">
        <div className="flex-none w-6 h-6 rounded-md bg-gradient-to-br from-cyan-400/90 to-violet-500/90 grid place-items-center shadow-[0_0_14px_rgba(34,211,238,0.25)]">
          <Bot size={13} className="text-[#04121a]" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[12.5px] font-semibold text-fc-text">Forcecode</span>
            {msg.providerLabel && (
              <span className="text-[10.5px] font-mono text-fc-faint border border-fc-border rounded px-1.5 py-px">
                {msg.providerLabel}
              </span>
            )}
            {msg.error && (
              <span className="text-[10.5px] text-red-400 flex items-center gap-1">
                <AlertTriangle size={10} /> сбой
              </span>
            )}
            <div className="flex-1" />
            {textOnly && (
              <button
                className="fc-icon-btn !w-6 !h-6 opacity-0 group-hover:opacity-100 focus:opacity-100"
                title="Копировать ответ"
                aria-label="Копировать ответ"
                onClick={() => {
                  void navigator.clipboard?.writeText(textOnly).then(() => {
                    setCopied(true)
                    setTimeout(() => setCopied(false), 1400)
                  })
                }}
              >
                {copied ? <span className="text-[10px] text-emerald-400">ok</span> : <Copy size={11} />}
              </button>
            )}
          </div>

          {msg.segments.map((seg, i) => {
            if (seg.kind === 'tool') return <ToolCard key={seg.id} seg={seg} />
            if (!seg.text) return null
            const isLast = i === msg.segments.length - 1
            return (
              <div key={`t-${i}`} className={streaming && isLast ? 'fc-caret' : ''}>
                <Markdown text={seg.text} />
              </div>
            )
          })}

          {msg.segments.length === 0 && streaming && (
            <div className="flex items-center gap-2 text-[12.5px] text-fc-faint">
              <span className="fc-spinner" />
              думаю…
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function UserMessage({ msg }: { msg: ChatMessage }) {
  const text = msg.segments.map((s) => (s.kind === 'text' ? s.text : '')).join('')
  return (
    <div className="fc-anim-in px-3.5 py-2 flex justify-end">
      <div className="max-w-[86%] rounded-xl rounded-br-sm bg-gradient-to-br from-cyan-500/16 to-violet-500/16 border border-cyan-400/25 px-3.5 py-2.5">
        <div className="flex gap-2 items-start">
          <div className="flex-1 min-w-0 text-[13.5px] leading-relaxed text-cyan-50 whitespace-pre-wrap break-words">
            {text}
          </div>
          <User size={13} className="text-cyan-300/80 flex-none mt-0.5" />
        </div>
      </div>
    </div>
  )
}

interface SpeechRecognitionLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  start(): void
  stop(): void
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null
  onend: (() => void) | null
  onerror: (() => void) | null
}

function InputArea() {
  const running = useStore((s) => s.running)
  const sendMessage = useStore((s) => s.sendMessage)
  const stopAgent = useStore((s) => s.stopAgent)
  const addToast = useStore((s) => s.addToast)
  const [value, setValue] = useState('')
  const [listening, setListening] = useState(false)
  const taRef = useRef<HTMLTextAreaElement>(null)
  const recRef = useRef<SpeechRecognitionLike | null>(null)

  const submit = () => {
    const t = value.trim()
    if (!t || running) return
    setValue('')
    sendMessage(t)
    requestAnimationFrame(() => taRef.current?.focus())
  }

  useLayoutEffect(() => {
    const ta = taRef.current
    if (!ta) return
    ta.style.height = '0px'
    ta.style.height = Math.min(150, ta.scrollHeight) + 'px'
  }, [value])

  const toggleMic = () => {
    const Ctor =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike }).webkitSpeechRecognition
    if (!Ctor) {
      addToast('Распознавание речи не поддерживается этим браузером', 'info')
      return
    }
    if (listening) {
      recRef.current?.stop()
      return
    }
    try {
      const rec = new Ctor()
      rec.lang = 'ru-RU'
      rec.continuous = false
      rec.interimResults = false
      rec.onresult = (e) => {
        const transcript = e.results[0]?.[0]?.transcript ?? ''
        if (transcript) setValue((v) => (v ? v + ' ' + transcript : transcript))
      }
      rec.onend = () => setListening(false)
      rec.onerror = () => {
        setListening(false)
        addToast('Микрофон недоступен', 'error')
      }
      recRef.current = rec
      rec.start()
      setListening(true)
    } catch {
      setListening(false)
      addToast('Не удалось запустить микрофон', 'error')
    }
  }

  return (
    <div className="flex-none px-3 pb-3 pt-1.5 border-t border-fc-border-soft bg-fc-panel/70">
      <div
        className={`rounded-xl border transition-all ${
          running
            ? 'border-amber-400/40 bg-amber-500/[0.04]'
            : 'border-fc-border bg-fc-elevated focus-within:border-cyan-500/50 focus-within:shadow-[0_0_0_3px_rgba(34,211,238,0.08)]'
        }`}
      >
        <textarea
          ref={taRef}
          rows={1}
          value={value}
          disabled={running}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e: KeyboardEvent<HTMLTextAreaElement>) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              submit()
            }
          }}
          placeholder={running ? 'Агент работает…' : 'Опишите задачу: «сделай игру», «лендинг», «нарисуй кота»…'}
          aria-label="Сообщение агенту"
          className="w-full resize-none bg-transparent px-3.5 py-2.5 text-[13.5px] leading-relaxed text-fc-text placeholder:text-fc-faint outline-none disabled:opacity-60 fc-scroll"
          style={{ maxHeight: 150 }}
        />
        <div className="flex items-center gap-1.5 px-2 pb-2">
          <button
            className={`fc-icon-btn ${listening ? '!text-red-400 !border-red-400/40 animate-pulse' : ''}`}
            onClick={toggleMic}
            title="Голосовой ввод"
            aria-label="Голосовой ввод"
          >
            <Mic size={14} />
          </button>
          <span className="text-[10.5px] text-fc-faint hidden sm:block">Enter — отправить · Shift+Enter — перенос</span>
          <div className="flex-1" />
          {running ? (
            <button
              className="fc-btn !py-1.5 !px-3 !border-red-500/45 !text-red-300 hover:!bg-red-500/10"
              onClick={stopAgent}
            >
              <Square size={11} fill="currentColor" />
              Стоп
            </button>
          ) : (
            <button
              className="fc-btn fc-btn-primary !py-1.5 !px-3 disabled:opacity-40 disabled:cursor-not-allowed"
              onClick={submit}
              disabled={!value.trim()}
              aria-label="Отправить"
            >
              <Send size={13} />
              Отправить
            </button>
          )}
        </div>
      </div>
      <p className="text-[10px] text-fc-faint/80 text-center mt-1.5 leading-relaxed">
        Бесплатные ИИ-модели · без API-ключей · код и ответы могут содержать ошибки — проверяйте в песочнице
      </p>
    </div>
  )
}

const QUICK_ACTIONS = [
  { icon: Gamepad2, label: 'Игра «Змейка»', prompt: 'Сделай классическую игру в змейку на canvas со счётом и рекордом' },
  { icon: LayoutTemplate, label: 'Лендинг кофейни', prompt: 'Сделай стильный адаптивный лендинг для кофейни с меню и ценами' },
  { icon: ListTodo, label: 'Todo-список', prompt: 'Сделай todo-список задач с фильтрами и сохранением в localStorage' },
  { icon: Calculator, label: 'Калькулятор', prompt: 'Сделай калькулятор с поддержкой клавиатуры' },
  { icon: ImageIcon, label: 'Нарисовать картинку', prompt: 'Нарисуй неонового кота в космосе и покажи на странице' },
  { icon: Sparkles, label: 'Что умеешь?', prompt: 'Что ты умеешь и как с тобой работать?' },
]

export function ChatPane() {
  const chat = useStore((s) => s.chat)
  const running = useStore((s) => s.running)
  const clearChat = useStore((s) => s.clearChat)
  const setSettingsOpen = useStore((s) => s.setSettingsOpen)
  const demoActive = useStore((s) => s.demoActive)
  const providerLabel = useStore((s) => s.providerLabel)
  const boxRef = useRef<HTMLDivElement>(null)
  const stick = useRef(true)

  const showQuick = chat.length <= 1 && !running

  useEffect(() => {
    const el = boxRef.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [chat, running])

  const onScroll = () => {
    const el = boxRef.current
    if (!el) return
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
  }

  return (
    <section className="h-full flex flex-col min-h-0 bg-fc-panel border-l border-fc-border">
      {/* header */}
      <div className="h-10 flex-none flex items-center gap-2 px-3 border-b border-fc-border-soft">
        <span className="relative flex-none w-5.5 h-5.5 rounded-md bg-gradient-to-br from-cyan-400 to-violet-500 grid place-items-center">
          <Bot size={12} className="text-[#04121a]" />
          {running && (
            <span className="absolute -right-0.5 -top-0.5 w-2 h-2 rounded-full bg-amber-400 animate-ping" />
          )}
        </span>
        <div className="min-w-0">
          <div className="text-[12.5px] font-semibold leading-none">Forcecode Agent</div>
          <div className="text-[10px] text-fc-faint leading-none mt-1 truncate">
            {running ? 'выполняет задачу…' : providerLabel ? `готов · ${providerLabel}` : 'готов к работе'}
          </div>
        </div>
        <div className="flex-1" />
        <button className="fc-icon-btn" onClick={clearChat} title="Очистить чат" aria-label="Очистить чат">
          <Eraser size={13.5} />
        </button>
        <button className="fc-icon-btn" onClick={() => useStore.getState().toggleChat()} title="Свернуть чат" aria-label="Свернуть чат">
          <ChevronRight size={14.5} />
        </button>
        <button className="fc-icon-btn" onClick={() => setSettingsOpen(true)} title="Настройки" aria-label="Настройки">
          <Settings size={13.5} />
        </button>
      </div>

      {demoActive && (
        <div className="flex-none flex items-start gap-2 px-3.5 py-2 bg-amber-500/[0.07] border-b border-amber-500/25 text-[11.5px] text-amber-200/95">
          <AlertTriangle size={13} className="flex-none mt-px text-amber-400" />
          <span>
            <b>Офлайн-демо:</b> бесплатные сервисы сейчас недоступны — ответы идут из заготовленных
            сценариев. Инструменты и песочница работают по-настоящему.{' '}
            <button className="underline hover:text-amber-100" onClick={() => setSettingsOpen(true)}>
              Настройки
            </button>
          </span>
        </div>
      )}

      {/* messages */}
      <div ref={boxRef} onScroll={onScroll} className="flex-1 overflow-y-auto fc-scroll min-h-0">
        {chat.map((msg) =>
          msg.role === 'user' ? (
            <UserMessage key={msg.id} msg={msg} />
          ) : (
            <AssistantMessage key={msg.id} msg={msg} streaming={running && msg.id === chat[chat.length - 1]?.id} />
          ),
        )}

        {showQuick && (
          <div className="px-3.5 pt-1 pb-3 fc-anim-in">
            <div className="text-[10.5px] uppercase tracking-[0.13em] text-fc-faint mb-2">
              Быстрый старт
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_ACTIONS.map((a) => {
                const Icon = a.icon
                return (
                  <button key={a.label} className="fc-chip !text-[12px]" onClick={() => useStore.getState().sendMessage(a.prompt)}>
                    <Icon size={12.5} />
                    {a.label}
                  </button>
                )
              })}
            </div>
          </div>
        )}
        <div className="h-2" />
      </div>

      <InputArea />
    </section>
  )
}

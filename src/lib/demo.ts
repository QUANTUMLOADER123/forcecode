// Offline demo agent — a scripted provider that speaks the exact same
// TOOL: protocol as the real models. Kicks in automatically when every
// free service is unreachable (offline, CORS blocks, rate limits), so the
// workspace is never dead. Clearly labelled as demo in the UI.

import type { ToolCall } from './toolparse'
import { PROJECTS, type ProjectDef } from './projects'

interface DemoStep {
  text?: string
  tool?: ToolCall
  /** pause after this step, ms */
  pause?: number
}

interface Scenario {
  steps: DemoStep[]
  final: string
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms)
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(t)
        reject(new DOMException('Aborted', 'AbortError'))
      },
      { once: true },
    )
  })

function detectLang(text: string): 'ru' | 'en' {
  return /[а-яё]/i.test(text) ? 'ru' : 'en'
}

function has(text: string, ...words: string[]): boolean {
  const t = text.toLowerCase()
  return words.some((w) => t.includes(w))
}

function projectSteps(project: ProjectDef, lang: 'ru' | 'en'): Scenario {
  const files = Object.entries(project.files)
  const steps: DemoStep[] = []

  steps.push({
    text:
      lang === 'ru'
        ? `Отличная задача — собираю **${project.label.toLowerCase()}**. План: разметка, стили, логика. Пишу файлы:\n\n`
        : `Great task — building **${project.label.toLowerCase()}**. Plan: markup, styles, logic. Writing files:\n\n`,
    pause: 350,
  })

  for (const [path, content] of files) {
    steps.push({
      tool: { name: 'write_file', args: { path, content } },
      pause: 220,
    })
    steps.push({ text: `✔ \`${path}\`\n`, pause: 60 })
  }

  steps.push({
    text: `\n${lang === 'ru' ? 'Проверяю, что всё запускается:' : 'Verifying it runs:'}\n\n`,
    pause: 300,
  })
  steps.push({
    tool: {
      name: 'run_js',
      args: {
        code: `const files = ${JSON.stringify(files.map(([p]) => p))};
console.log('Проверка проекта: ' + files.length + ' файла(ов) записано');
files.forEach(f => console.log(' • ' + f));
console.log('OK: проект готов к запуску в Превью');`,
      },
    },
    pause: 400,
  })

  steps.push({
    tool: { name: 'open_preview', args: { path: project.entry } },
    pause: 250,
  })

  const final =
    lang === 'ru'
      ? `Готово! 🎉 Проект **${project.label.toLowerCase()}** собран и открыт во вкладке **Превью**.

**Что внутри:**
${files.map(([p]) => `- \`${p}\``).join('\n')}

Попробуйте:
- изменить что-нибудь в редакторе и нажать **▶ Run** (\`Ctrl+Enter\`)
- спросить меня что-нибудь ещё — например *«добавь тёмную тему»* или *«сделай кнопку паузы»*

> 💡 Это **офлайн-демо-режим**: бесплатные ИИ-сервисы сейчас недоступны, но весь интерфейс, инструменты и песочница работают по-настоящему.`
      : `Done! 🎉 The **${project.label.toLowerCase()}** project is built and open in the **Preview** tab.

**Files:**
${files.map(([p]) => `- \`${p}\``).join('\n')}

Try it:
- edit something in the editor and hit **▶ Run** (\`Ctrl+Enter\`)
- ask me anything else, e.g. *"add a dark theme"* or *"add a pause button"*

> 💡 This is **offline demo mode**: the free AI services are unreachable right now, but the UI, tools and sandbox are fully real.`

  return { steps, final }
}

function imageScenario(prompt: string, lang: 'ru' | 'en'): Scenario {
  const clean = prompt.trim() || (lang === 'ru' ? 'неоновый кот в космосе' : 'neon cat in space')
  const path = '/img/generated.png'
  const steps: DemoStep[] = [
    {
      text:
        lang === 'ru'
          ? `Генерирую изображение через бесплатный сервис Pollinations (без ключа):\n\n`
          : `Generating an image via the free Pollinations service (no key):\n\n`,
      pause: 300,
    },
    { tool: { name: 'generate_image', args: { prompt: clean, path } }, pause: 600 },
    {
      text: `\n${lang === 'ru' ? 'Собираю страницу-витрину для картинки:' : 'Building a showcase page for it:'}\n\n`,
      pause: 250,
    },
    {
      tool: {
        name: 'write_file',
        args: {
          path: '/index.html',
          content: `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Галерея</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: system-ui, sans-serif;
      background: #07090f;
      color: #e2e8f0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      padding: 30px;
    }
    .card {
      max-width: 640px;
      width: 100%;
      background: #0d131d;
      border: 1px solid rgba(148, 163, 184, 0.18);
      border-radius: 18px;
      overflow: hidden;
      box-shadow: 0 30px 70px rgba(0, 0, 0, 0.5);
    }
    img { width: 100%; display: block; aspect-ratio: 16 / 10; object-fit: cover; background: #111a27; }
    .meta { padding: 18px 20px; }
    h1 { font-size: 18px; margin-bottom: 6px; background: linear-gradient(90deg, #22d3ee, #a78bfa); -webkit-background-clip: text; background-clip: text; color: transparent; }
    p { color: #94a3b8; font-size: 14px; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="card">
    <img src="${path}" alt="${clean.replace(/"/g, '&quot;')}" onerror="this.style.display='none'" />
    <div class="meta">
      <h1>${clean.replace(/</g, '&lt;')}</h1>
      <p>Изображение сгенерировано бесплатной моделью Flux через Pollinations.ai — без API-ключей.</p>
    </div>
  </div>
  <script>console.log('Витрина изображения загружена');</script>
</body>
</html>`,
        },
      },
      pause: 300,
    },
    { tool: { name: 'open_preview', args: { path: '/index.html' } }, pause: 200 },
  ]
  const final =
    lang === 'ru'
      ? `Картинка сохранена в \`${path}\` и открыта в **Превью**.

Она генерируется сервисом **Pollinations.ai** — полностью бесплатно и без ключей. Хотите другой промпт или другую страницу под неё — просто скажите.`
      : `The image is saved to \`${path}\` and open in **Preview**.

It was generated by **Pollinations.ai** — fully free, no keys. Want another prompt or a different page around it — just say.`
  return { steps, final }
}

function greetingScenario(lang: 'ru' | 'en'): Scenario {
  const final =
    lang === 'ru'
      ? `Привет! Я **Forcecode** — AI-агент внутри этой IDE. 👋

Я работаю на **полностью бесплатных моделях** (Pollinations.ai и других открытых сервисах) — **без API-ключей**.

**Что умею:**
- 📝 писать и редактировать файлы прямо в проекте
- ▶ запускать JavaScript в песочнице и чинить ошибки
- 🖼 генерировать картинки бесплатными моделями
- 🌐 собирать лендинги, игры, дашборды и мини-приложения

Просто опишите задачу — и я начну строить. Например:
- *«Сделай игру в змейку»*
- *«Лендинг для кофейни»*
- *«Todo-список с фильтрами»*`
      : `Hi! I'm **Forcecode** — an AI agent living inside this IDE. 👋

I run on **completely free models** (Pollinations.ai and other open services) — **no API keys**.

**What I can do:**
- ✍️ write and edit files right in your project
- ▶ run JavaScript in a sandbox and fix errors
- 🖼 generate images with free models
- 🌐 build landings, games, dashboards and mini-apps

Just describe the task and I'll start building. For example:
- *"Make a snake game"*
- *"Landing page for a coffee shop"*
- *"Todo list with filters"*`
  return { steps: [], final }
}

function defaultScenario(lang: 'ru' | 'en'): Scenario {
  const final =
    lang === 'ru'
      ? `Сейчас я работаю в **офлайн-демо-режиме**: все бесплатные ИИ-сервисы временно недоступны (лимиты или сети), поэтому отвечаю по заранее заготовленным сценариям.

Но интерфейс, редактор, песочница и инструменты — настоящие. Попробуйте:

- 🎮 **«Сделай игру в змейку»** — полноценная игра на canvas
- ☕ **«Лендинг для кофейни»** — адаптивная страница
- ✅ **«Todo-список»** — задачи с фильтрами и localStorage
- 🧮 **«Калькулятор»** — с поддержкой клавиатуры
- 🖼 **«Нарисуй кота в космосе»** — генерация картинки

Как только бесплатные сервисы оживут (обычно это быстро), я снова начну думать самостоятельно — просто отправьте сообщение ещё раз.`
      : `I'm currently in **offline demo mode**: all free AI services are temporarily unreachable (rate limits or network), so I reply from preloaded scenarios.

But the UI, editor, sandbox and tools are real. Try:

- 🎮 *"Make a snake game"* — a full canvas game
- ☕ *"Landing page for a coffee shop"* — responsive page
- ✅ *"Todo list"* — tasks with filters and localStorage
- 🧮 *"Calculator"* — keyboard support
- 🖼 *"Draw a cat in space"* — image generation

As soon as the free services come back (usually quickly), I'll think on my own again — just resend your message.`
  return { steps: [], final }
}

/** Pick a scenario for the given user text. */
export function pickScenario(userText: string): Scenario {
  const lang = detectLang(userText)
  const t = userText.toLowerCase()

  if (has(t, 'привет', 'здравств', 'hello', 'hi ', 'что умеешь', 'кто ты', 'help', 'помощь') && t.length < 80) {
    return greetingScenario(lang)
  }
  for (const p of PROJECTS) {
    if (has(t, ...hintWords(p))) return projectSteps(p, lang)
  }
  if (has(t, 'картин', 'изображ', 'нарис', ' аватар', 'image', 'draw ', 'picture', 'фото')) {
    const m = userText.match(/(?:нарисуй|сделай|сгенерируй|draw|generate|make)\s+(?:мне\s+)?(.+)/i)
    const prompt = m?.[1]?.trim() || userText
    return imageScenario(prompt, lang)
  }
  return defaultScenario(lang)
}

function hintWords(p: ProjectDef): string[] {
  switch (p.id) {
    case 'snake':
      return ['змейк', 'snake', 'гадюк', 'rattler']
    case 'landing':
      return ['лендинг', 'landing', 'сайт', 'website', 'кофейн', 'coffee', 'визитк']
    case 'todo':
      return ['todo', 'туду', 'задач', 'список дел', 'checklist']
    case 'calc':
      return ['калькулятор', 'calculator', 'калькул']
    default:
      return [p.id]
  }
}

/** Stream a demo turn: emits text + TOOL lines like a real model would. */
export async function* demoStream(
  userText: string,
  iteration: number,
  signal?: AbortSignal,
): AsyncGenerator<string> {
  const scenario = pickScenario(userText)
  const lang = detectLang(userText)

  if (iteration > 0) {
    // Second+ pass: tools already executed — deliver the final answer.
    for (const chunk of chunkText(scenario.final)) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
      yield chunk
      await sleep(12, signal)
    }
    return
  }

  const steps = scenario.steps
  if (steps.length === 0) {
    for (const chunk of chunkText(scenario.final)) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
      yield chunk
      await sleep(14, signal)
    }
    return
  }

  for (const step of steps) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')

    if (step.text) {
      for (const chunk of chunkText(step.text)) {
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
        yield chunk
        await sleep(10, signal)
      }
    }
    if (step.tool) {
      yield `TOOL: ${JSON.stringify(step.tool)}\n`
    }
    if (step.pause) await sleep(step.pause, signal)
  }

  // Final answer comes on the next iteration, after tool results arrive.
  void lang
}

function* chunkText(text: string, size = 5): Generator<string> {
  for (let i = 0; i < text.length; i += size) {
    yield text.slice(i, i + size)
  }
}

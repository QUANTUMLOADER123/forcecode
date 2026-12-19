/* Headless smoke test: boots the real app, runs the agent end-to-end
 * (sandbox blocks external AI, so this exercises the offline-demo path),
 * captures screenshots and fails on any page error. */
import chromium from '@sparticuz/chromium'
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const errors = []
const notes = []
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
/**
 * Capture via CDP fromSurface:false — the default surface capture returns
 * stale composited layers under headless SwiftShader (e.g. an old modal frame
 * lingering over fresh content even though it is gone from the DOM).
 */
const shot = async (path, target) => {
  const client = await target.target().createCDPSession()
  try {
    // Probe-proven recipe: a visible DOM mutation forces the compositor to
    // run a full frame with the CURRENT state; without it captures may
    // return pixels from an older paint (zoom-only tricks do not damage
    // the surface, so they do not help).
    await target.evaluate(
      () =>
        new Promise((res) => {
          const m = document.createElement('div')
          m.id = '__shot_marker'
          m.style.cssText = 'position:fixed;top:0;left:0;width:2px;height:2px;background:#f0f;z-index:2147483647'
          document.body.appendChild(m)
          requestAnimationFrame(() => {
            m.remove()
            requestAnimationFrame(res)
          })
        }),
    )
    await wait(250)
    const { data } = await client.send('Page.captureScreenshot', { format: 'png', fromSurface: false })
    fs.writeFileSync(path, Buffer.from(data, 'base64'))
  } finally {
    await client.detach()
  }
}



const browser = await puppeteer.launch({
  args: [
    ...chromium.args,
    '--no-sandbox',
    '--disable-setuid-sandbox',
    // Prevent the renderer from being throttled/backgrounded — otherwise it
    // skips painting and screenshots return stale frames.
    '--disable-renderer-backgrounding',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-features=CalculateNativeWinOcclusion',
    '--run-all-compositor-stages-before-draw',
  ],
  executablePath: await chromium.executablePath(),
  headless: true,
  env: { ...process.env, LD_LIBRARY_PATH: '/tmp/al2023/lib' },
  defaultViewport: { width: 1500, height: 940, deviceScaleFactor: 1 },
})

const page = await browser.newPage()
const EXPECTED_NET = /ERR_CONNECTION|Failed to load resource|net::ERR|ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED/i
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
page.on('console', (msg) => {
  if (msg.type() === 'error' && !EXPECTED_NET.test(msg.text())) {
    errors.push('console.error: ' + msg.text().slice(0, 300))
  }
})
page.on('requestfailed', (req) => {
  const url = req.url()
  if (!url.startsWith('data:')) notes.push('reqfail: ' + url.slice(0, 120))
})

try {
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded', timeout: 45000 })
  await wait(4500)
  await shot('smoke-1-initial.png', page)

  // 1) greeting turn → demo provider (external AI is blocked in sandbox)
  await page.type('textarea[aria-label="Сообщение агенту"]', 'привет')
  await page.keyboard.press('Enter')
  await wait(9000)
  await shot('smoke-2-greeting.png', page)

  const chatText1 = await page.$$eval('.fc-md', (els) => els.map((e) => e.textContent).join('\n'))
  notes.push('chat-after-greeting: ' + chatText1.slice(0, 200).replace(/\n/g, ' | '))

  // 2) full project build via demo scenario (tools + sandbox + preview)
  const input = await page.$('textarea[aria-label="Сообщение агенту"]')
  await input.type('сделай калькулятор')
  await page.keyboard.press('Enter')
  await wait(22000)
  const chatAt3 = await page.evaluate(() => {
    const t = document.body.innerText
    return {
      userBubble: t.includes('сделай калькулятор'),
      demoDone: t.includes('Проект калькулятор собран') || t.includes('собран'),
      streaming: t.includes('думает') || t.includes('Думаю'),
    }
  })
  notes.push('chat-at-shot3: ' + JSON.stringify(chatAt3))
  await shot('smoke-3-project.png', page)

  // files must exist in the tree
  const treeText = await page.$$eval('[role="tree"]', (els) => els.map((e) => e.textContent).join(' '))
  notes.push('tree: ' + treeText.slice(0, 300))

  const hasCalc = treeText.includes('calculator') || treeText.includes('index.html') || treeText.includes('app.js')
  if (!hasCalc) errors.push('file tree does not contain project files: ' + treeText.slice(0, 200))

  // preview tab should be open with rendered calculator
  const previewFrame = await page.$('iframe[title="Превью проекта"]')
  if (!previewFrame) {
    notes.push('preview iframe not found, clicking Превью tab manually')
    const tabs = await page.$$('button')
    for (const t of tabs) {
      const label = await t.evaluate((el) => el.textContent || '')
      if (label.includes('Превью')) {
        await t.click()
        break
      }
    }
    await wait(1500)
  }
  await shot('smoke-4-preview.png', page)

  // 3) command palette (deterministic waits)
  await page.keyboard.down('Control')
  await page.keyboard.press('KeyK')
  await page.keyboard.up('Control')
  await page.waitForSelector('div[role="dialog"][aria-label="Командная палитра"]', { timeout: 8000 })
  await wait(400)
  await shot('smoke-5-palette.png', page)
  await page.keyboard.press('Escape')
  await page.waitForFunction(
    () => !document.querySelector('div[aria-label="Командная палитра"]'),
    { timeout: 8000 },
  )
  await wait(300)

  // 4) settings modal
  await page.click('button[aria-label="Настройки"]')
  await page.waitForSelector('div[role="dialog"][aria-label="Настройки"]', { timeout: 8000 })
  await wait(400)
  await shot('smoke-6-settings.png', page)
  await page.keyboard.press('Escape')
  await page.waitForFunction(
    () => !document.querySelector('div[aria-label="Настройки"]'),
    { timeout: 8000 },
  )
  await wait(300)

  // 5) image generation scenario → gallery
  const input2 = await page.$('textarea[aria-label="Сообщение агенту"]')
  await input2.type('нарисуй неонового кота в космосе')
  await page.keyboard.press('Enter')
  await wait(18000)
  const stateBefore = await page.evaluate(() => ({
    settings: !!document.querySelector('div[aria-label="Настройки"]'),
    palette: !!document.querySelector('div[aria-label="Командная палитра"]'),
  }))
  notes.push('state-before-gallery: ' + JSON.stringify(stateBefore))
  if (stateBefore.settings) {
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => !document.querySelector('div[aria-label="Настройки"]'), { timeout: 5000 })
    await wait(300)
  }
  const galleryBtn = await page.$$eval('button', (btns) => {
    const idx = btns.findIndex((b) => (b.textContent || '').includes('Изображения'))
    return {
      idx,
      desc:
        idx >= 0
          ? (btns[idx].getAttribute('aria-label') || '') +
            ' | ' +
            (btns[idx].textContent || '').slice(0, 40) +
            ' | visible=' +
            !!(btns[idx].offsetParent)
          : 'not found',
    }
  })
  notes.push('gallery-btn: ' + JSON.stringify(galleryBtn))
  if (galleryBtn.idx >= 0) {
    const btns = await page.$$('button')
    await btns[galleryBtn.idx].click()
    await wait(1200)
  }
  const stateAfter = await page.evaluate(() => ({
    settingsDom: !!document.querySelector('div[aria-label="Настройки"]'),
    settingsText: document.body.innerText.includes('Токен Pollinations'),
    dialogs: [...document.querySelectorAll('[role="dialog"]')].map((d) => d.getAttribute('aria-label')),
    imagesTab: [...document.querySelectorAll('button')].some(
      (b) => (b.textContent || '').includes('Изображения') && b.className.includes('text-fc-text'),
    ),
  }))
  notes.push('state-after-gallery: ' + JSON.stringify(stateAfter))
  await shot('smoke-7-images.png', page)
  const imgFiles = await page.$$eval('[role="tree"]', (els) => els.map((e) => e.textContent).join(' '))
  notes.push('tree-after-image: ' + imgFiles.slice(0, 200))

  // 6) mobile viewport
  const mobile = await browser.newPage()
  mobile.on('pageerror', (e) => errors.push('mobile pageerror: ' + e.message))
  mobile.on('console', (msg) => {
    if (msg.type() === 'error' && !EXPECTED_NET.test(msg.text())) {
      errors.push('mobile console.error: ' + msg.text().slice(0, 300))
    }
  })
  await mobile.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 })
  await mobile.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded', timeout: 45000 })
  await wait(4500)
  await shot('smoke-8-mobile-chat.png', mobile)
  // tap the backdrop (left edge) to close overlays → editor view
  await mobile.mouse.click(12, 400)
  await wait(800)
  await shot('smoke-9-mobile-editor.png', mobile)
  await mobile.close()
} catch (err) {
  errors.push('fatal: ' + (err && err.message))
}

console.log('=== NOTES ===')
for (const n of notes) console.log(' -', n)
console.log('=== ERRORS (' + errors.length + ') ===')
for (const e of errors) console.log(' !', e)

await browser.close()
process.exit(errors.length ? 1 : 0)

/* Headless smoke test: boots the real app, runs the agent end-to-end
 * (sandbox blocks external AI, so this exercises the offline-demo path),
 * captures screenshots and fails on any page error. */
import chromium from '@sparticuz/chromium'
import puppeteer from 'puppeteer-core'

const errors = []
const notes = []
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

const browser = await puppeteer.launch({
  args: [...chromium.args, '--no-sandbox', '--disable-setuid-sandbox'],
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
  await page.screenshot({ path: 'smoke-1-initial.png' })

  // 1) greeting turn → demo provider (external AI is blocked in sandbox)
  await page.type('textarea[aria-label="Сообщение агенту"]', 'привет')
  await page.keyboard.press('Enter')
  await wait(9000)
  await page.screenshot({ path: 'smoke-2-greeting.png' })

  const chatText1 = await page.$$eval('.fc-md', (els) => els.map((e) => e.textContent).join('\n'))
  notes.push('chat-after-greeting: ' + chatText1.slice(0, 200).replace(/\n/g, ' | '))

  // 2) full project build via demo scenario (tools + sandbox + preview)
  const input = await page.$('textarea[aria-label="Сообщение агенту"]')
  await input.type('сделай калькулятор')
  await page.keyboard.press('Enter')
  await wait(22000)
  await page.screenshot({ path: 'smoke-3-project.png' })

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
  await page.screenshot({ path: 'smoke-4-preview.png' })

  // 3) command palette (deterministic waits)
  await page.keyboard.down('Control')
  await page.keyboard.press('KeyK')
  await page.keyboard.up('Control')
  await page.waitForSelector('div[role="dialog"][aria-label="Командная палитра"]', { timeout: 8000 })
  await wait(400)
  await page.screenshot({ path: 'smoke-5-palette.png' })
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
  await page.screenshot({ path: 'smoke-6-settings.png' })
  await page.keyboard.press('Escape')
} catch (err) {
  errors.push('fatal: ' + (err && err.message))
}

console.log('=== NOTES ===')
for (const n of notes) console.log(' -', n)
console.log('=== ERRORS (' + errors.length + ') ===')
for (const e of errors) console.log(' !', e)

await browser.close()
process.exit(errors.length ? 1 : 0)
